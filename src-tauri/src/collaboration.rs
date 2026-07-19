use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, watch};
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::protocol::{CloseFrame, Message, WebSocketConfig};
use tokio_tungstenite::{accept_hdr_async_with_config, WebSocketStream};

const FRAME_DOCUMENT_UPDATE: u8 = 0x01;
const FRAME_AWARENESS_UPDATE: u8 = 0x02;
const FRAME_DOCUMENT_SNAPSHOT: u8 = 0x03;
const MAX_MESSAGE_BYTES: usize = 8 * 1024 * 1024;
const MAX_AWARENESS_BYTES: usize = 64 * 1024;
const MAX_CONTROL_BYTES: usize = 4 * 1024;
const MAX_HISTORY_BYTES: usize = 32 * 1024 * 1024;
const MAX_HISTORY_UPDATES: usize = 1024;
const MAX_MESSAGES_PER_SECOND: u32 = 120;
const MAX_BYTES_PER_SECOND: usize = 8 * 1024 * 1024;
const MAX_CONNECTIONS_PER_ROOM: usize = 64;
const MAX_ROOMS: usize = 32;
const MAX_INVITES_PER_ROOM: usize = 32;
const BROADCAST_CAPACITY: usize = 512;

static HOST: OnceLock<Mutex<Option<HostHandle>>> = OnceLock::new();
static HOST_STARTING: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CollaborationInvite {
    relay_url: String,
    invite_url: String,
    room_id: String,
    room_name: String,
    scope: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CollaborationHostStatus {
    running: bool,
    bind_address: Option<String>,
    port: Option<u16>,
    advertised_host: Option<String>,
    started_at: Option<u64>,
    rooms: Vec<CollaborationRoomStatus>,
    last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CollaborationRoomStatus {
    room_id: String,
    room_name: String,
    connections: usize,
    participant_count: usize,
    invite_count: usize,
    document_version: u64,
    replay_bytes: usize,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
enum ClientControl {
    PresenceRegister { client_id: u64 },
}

#[derive(Debug, Clone)]
struct AuthContext {
    room_id: String,
}

struct HostHandle {
    bind_address: IpAddr,
    local_address: SocketAddr,
    advertised_host: String,
    started_at: u64,
    state: Arc<Mutex<RelayState>>,
    last_error: Arc<Mutex<Option<String>>>,
    stop: watch::Sender<bool>,
    task: JoinHandle<()>,
}

struct RelayState {
    rooms: HashMap<String, Room>,
}

struct Room {
    name: String,
    tokens: HashSet<String>,
    connections: HashSet<String>,
    participants: HashMap<String, u64>,
    awareness: HashMap<String, Vec<u8>>,
    snapshot: Option<StoredDocumentFrame>,
    updates: VecDeque<StoredDocumentFrame>,
    replay_bytes: usize,
    document_version: u64,
    outbound: broadcast::Sender<BroadcastMessage>,
}

#[derive(Clone)]
struct StoredDocumentFrame {
    version: u64,
    payload: Vec<u8>,
}

#[derive(Clone)]
struct BroadcastMessage {
    origin: String,
    skip_origin: bool,
    message: Message,
}

struct JoinedRoom {
    receiver: broadcast::Receiver<BroadcastMessage>,
    replay: Vec<Message>,
    document_version: u64,
}

struct RateLimiter {
    window_started: Instant,
    messages: u32,
    bytes: usize,
}

struct StartGuard;

impl Drop for StartGuard {
    fn drop(&mut self) {
        HOST_STARTING.store(false, Ordering::Release);
    }
}

impl Room {
    fn new(name: String, token: String) -> Self {
        let (outbound, _) = broadcast::channel(BROADCAST_CAPACITY);
        Self {
            name,
            tokens: HashSet::from([token]),
            connections: HashSet::new(),
            participants: HashMap::new(),
            awareness: HashMap::new(),
            snapshot: None,
            updates: VecDeque::new(),
            replay_bytes: 0,
            document_version: 0,
            outbound,
        }
    }

    fn replay(&self) -> Vec<Message> {
        let mut messages = Vec::with_capacity(self.updates.len() + self.awareness.len() + 1);
        if let Some(snapshot) = &self.snapshot {
            messages.push(Message::binary(server_document_frame(
                FRAME_DOCUMENT_SNAPSHOT,
                snapshot.version,
                &snapshot.payload,
            )));
        }
        messages.extend(self.updates.iter().map(|update| {
            Message::binary(server_document_frame(
                FRAME_DOCUMENT_UPDATE,
                update.version,
                &update.payload,
            ))
        }));
        messages.extend(self.awareness.values().cloned().map(Message::binary));
        messages
    }

    fn apply_update(&mut self, payload: Vec<u8>) -> Result<BroadcastMessage, ProtocolError> {
        if self.updates.len() >= MAX_HISTORY_UPDATES
            || self.replay_bytes.saturating_add(payload.len()) > MAX_HISTORY_BYTES
        {
            return Err(ProtocolError::SnapshotRequired);
        }
        self.document_version = self.document_version.saturating_add(1);
        let stored = StoredDocumentFrame {
            version: self.document_version,
            payload,
        };
        self.replay_bytes = self.replay_bytes.saturating_add(stored.payload.len());
        let message = Message::binary(server_document_frame(
            FRAME_DOCUMENT_UPDATE,
            stored.version,
            &stored.payload,
        ));
        self.updates.push_back(stored);
        Ok(BroadcastMessage {
            origin: String::new(),
            skip_origin: false,
            message,
        })
    }

    fn apply_snapshot(
        &mut self,
        base_version: u64,
        payload: Vec<u8>,
    ) -> Result<BroadcastMessage, ProtocolError> {
        if base_version != self.document_version {
            return Err(ProtocolError::StaleSnapshot(self.document_version));
        }
        self.document_version = self.document_version.saturating_add(1);
        let snapshot = StoredDocumentFrame {
            version: self.document_version,
            payload,
        };
        self.replay_bytes = snapshot.payload.len();
        self.updates.clear();
        let message = Message::binary(server_document_frame(
            FRAME_DOCUMENT_SNAPSHOT,
            snapshot.version,
            &snapshot.payload,
        ));
        self.snapshot = Some(snapshot);
        Ok(BroadcastMessage {
            origin: String::new(),
            skip_origin: false,
            message,
        })
    }
}

impl RateLimiter {
    fn new() -> Self {
        Self {
            window_started: Instant::now(),
            messages: 0,
            bytes: 0,
        }
    }

    fn check(&mut self, bytes: usize) -> bool {
        if self.window_started.elapsed() >= Duration::from_secs(1) {
            self.window_started = Instant::now();
            self.messages = 0;
            self.bytes = 0;
        }
        self.messages = self.messages.saturating_add(1);
        self.bytes = self.bytes.saturating_add(bytes);
        self.messages <= MAX_MESSAGES_PER_SECOND && self.bytes <= MAX_BYTES_PER_SECOND
    }
}

#[derive(Debug, PartialEq, Eq)]
enum ProtocolError {
    InvalidFrame(&'static str),
    SnapshotRequired,
    StaleSnapshot(u64),
    RoomMissing,
}

#[tauri::command]
pub(crate) async fn collaboration_start_host(
    bind_address: Option<String>,
    port: Option<u16>,
    advertised_host: Option<String>,
    room_name: Option<String>,
) -> Result<CollaborationInvite, String> {
    if HOST_STARTING.swap(true, Ordering::AcqRel) {
        return Err("A collaboration host is already starting.".to_string());
    }
    let _start_guard = StartGuard;
    {
        let mut host = host_slot()?;
        if host
            .as_ref()
            .is_some_and(|handle| !handle.task.is_finished())
        {
            let handle = host.as_ref().expect("checked running host");
            if let Some(requested_bind) = bind_address.as_deref() {
                if parse_bind_address(requested_bind)? != handle.bind_address {
                    return Err(format!(
                        "The collaboration host is already bound to {}.",
                        handle.bind_address
                    ));
                }
            }
            if port
                .is_some_and(|requested| requested != 0 && requested != handle.local_address.port())
            {
                return Err(format!(
                    "The collaboration host is already using port {}.",
                    handle.local_address.port()
                ));
            }
            return create_room_on_host(handle, room_name.as_deref(), advertised_host.as_deref());
        }
        if host
            .as_ref()
            .is_some_and(|handle| handle.task.is_finished())
        {
            host.take();
        }
    }

    let bind_ip = parse_bind_address(bind_address.as_deref().unwrap_or("127.0.0.1"))?;
    let advertised = validate_advertised_host(advertised_host.as_deref(), bind_ip)?;
    let listener = TcpListener::bind(SocketAddr::new(bind_ip, port.unwrap_or(0)))
        .await
        .map_err(|error| format!("Cannot bind the collaboration relay: {error}"))?;
    let local_address = listener
        .local_addr()
        .map_err(|error| format!("Cannot inspect the collaboration relay address: {error}"))?;
    let room_id = random_hex(16)?;
    let token = random_hex(32)?;
    let room_name = sanitize_room_name(room_name.as_deref().unwrap_or("Axoli workspace"))?;
    let state = Arc::new(Mutex::new(RelayState {
        rooms: HashMap::from([(room_id.clone(), Room::new(room_name.clone(), token.clone()))]),
    }));
    let last_error = Arc::new(Mutex::new(None));
    let (stop, stop_receiver) = watch::channel(false);
    let task = tokio::spawn(run_relay(
        listener,
        Arc::clone(&state),
        Arc::clone(&last_error),
        stop_receiver,
    ));
    let started_at = unix_time();
    let invite = build_invite(
        &advertised,
        local_address.port(),
        &room_id,
        &room_name,
        &token,
        bind_ip,
    );
    *host_slot()? = Some(HostHandle {
        bind_address: bind_ip,
        local_address,
        advertised_host: advertised,
        started_at,
        state,
        last_error,
        stop,
        task,
    });
    Ok(invite)
}

#[tauri::command]
pub(crate) fn collaboration_create_invite(
    room_id: String,
    advertised_host: Option<String>,
) -> Result<CollaborationInvite, String> {
    let host = host_slot()?;
    let handle = host
        .as_ref()
        .filter(|handle| !handle.task.is_finished())
        .ok_or_else(|| "The in-app collaboration host is not running.".to_string())?;
    let advertised = match advertised_host {
        Some(value) => validate_advertised_host(Some(&value), handle.bind_address)?,
        None => handle.advertised_host.clone(),
    };
    let token = random_hex(32)?;
    let mut state = lock(&handle.state, "collaboration relay")?;
    let room = state
        .rooms
        .get_mut(&room_id)
        .ok_or_else(|| "The requested collaboration room does not exist.".to_string())?;
    if room.tokens.len() >= MAX_INVITES_PER_ROOM {
        return Err(format!(
            "This room already has the maximum of {MAX_INVITES_PER_ROOM} active invites."
        ));
    }
    room.tokens.insert(token.clone());
    Ok(build_invite(
        &advertised,
        handle.local_address.port(),
        &room_id,
        &room.name,
        &token,
        handle.bind_address,
    ))
}

#[tauri::command]
pub(crate) fn collaboration_revoke_invite(room_id: String, token: String) -> Result<bool, String> {
    if !is_lower_hex(&room_id, 32) || !is_lower_hex(&token, 64) {
        return Err("The room id or invite token is invalid.".to_string());
    }
    let host = host_slot()?;
    let handle = host
        .as_ref()
        .ok_or_else(|| "The in-app collaboration host is not running.".to_string())?;
    let mut state = lock(&handle.state, "collaboration relay")?;
    let room = state
        .rooms
        .get_mut(&room_id)
        .ok_or_else(|| "The requested collaboration room does not exist.".to_string())?;
    Ok(room.tokens.remove(&token))
}

#[tauri::command]
pub(crate) async fn collaboration_stop_host() -> Result<CollaborationHostStatus, String> {
    let handle = host_slot()?.take();
    if let Some(mut handle) = handle {
        let _ = handle.stop.send(true);
        if tokio::time::timeout(Duration::from_secs(2), &mut handle.task)
            .await
            .is_err()
        {
            handle.task.abort();
        }
    }
    Ok(inactive_status())
}

#[tauri::command]
pub(crate) fn collaboration_host_status() -> Result<CollaborationHostStatus, String> {
    let host = host_slot()?;
    let Some(handle) = host.as_ref() else {
        return Ok(inactive_status());
    };
    let last_error = lock(&handle.last_error, "collaboration error state")?.clone();
    let running = !handle.task.is_finished() && last_error.is_none();
    let state = lock(&handle.state, "collaboration relay")?;
    let mut rooms = state
        .rooms
        .iter()
        .map(|(room_id, room)| CollaborationRoomStatus {
            room_id: room_id.clone(),
            room_name: room.name.clone(),
            connections: room.connections.len(),
            participant_count: room.participants.len(),
            invite_count: room.tokens.len(),
            document_version: room.document_version,
            replay_bytes: room.replay_bytes,
        })
        .collect::<Vec<_>>();
    rooms.sort_by(|left, right| left.room_id.cmp(&right.room_id));
    Ok(CollaborationHostStatus {
        running,
        bind_address: Some(handle.bind_address.to_string()),
        port: Some(handle.local_address.port()),
        advertised_host: Some(handle.advertised_host.clone()),
        started_at: Some(handle.started_at),
        rooms,
        last_error,
    })
}

async fn run_relay(
    listener: TcpListener,
    state: Arc<Mutex<RelayState>>,
    last_error: Arc<Mutex<Option<String>>>,
    mut stop: watch::Receiver<bool>,
) {
    loop {
        tokio::select! {
            changed = stop.changed() => {
                if changed.is_err() || *stop.borrow() {
                    break;
                }
            }
            accepted = listener.accept() => {
                match accepted {
                    Ok((stream, _peer)) => {
                        let _ = stream.set_nodelay(true);
                        tokio::spawn(handle_connection(stream, Arc::clone(&state), stop.clone()));
                    }
                    Err(error) => {
                        if !*stop.borrow() {
                            if let Ok(mut slot) = last_error.lock() {
                                *slot = Some(format!("The collaboration listener stopped: {error}"));
                            }
                        }
                        break;
                    }
                }
            }
        }
    }
}

#[expect(
    clippy::result_large_err,
    reason = "tungstenite's authenticated handshake callback requires its concrete HTTP error response"
)]
async fn handle_connection(
    stream: TcpStream,
    state: Arc<Mutex<RelayState>>,
    mut stop: watch::Receiver<bool>,
) {
    let authenticated = Arc::new(Mutex::new(None));
    let callback_auth = Arc::clone(&authenticated);
    let callback_state = Arc::clone(&state);
    let callback = move |request: &Request, response: Response| {
        let auth = callback_state
            .lock()
            .ok()
            .and_then(|state| authenticate_request(request, &state));
        match auth {
            Some(auth) => {
                if let Ok(mut slot) = callback_auth.lock() {
                    *slot = Some(auth);
                    Ok(response)
                } else {
                    Err(handshake_error(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "Relay unavailable",
                    ))
                }
            }
            None => Err(handshake_error(
                StatusCode::UNAUTHORIZED,
                "Invalid room invite",
            )),
        }
    };
    let config = WebSocketConfig::default()
        .read_buffer_size(8 * 1024)
        .write_buffer_size(16 * 1024)
        .max_message_size(Some(MAX_MESSAGE_BYTES))
        .max_frame_size(Some(MAX_MESSAGE_BYTES));
    let websocket = match accept_hdr_async_with_config(stream, callback, Some(config)).await {
        Ok(websocket) => websocket,
        Err(_) => return,
    };
    let auth = match authenticated.lock().ok().and_then(|mut slot| slot.take()) {
        Some(auth) => auth,
        None => return,
    };
    let connection_id = match random_hex(12) {
        Ok(value) => value,
        Err(_) => return,
    };
    let joined = match join_room(&state, &auth.room_id, &connection_id) {
        Ok(joined) => joined,
        Err(_) => {
            close_socket(websocket, CloseCode::Again, "Room is full or unavailable").await;
            return;
        }
    };
    run_connection(websocket, state, auth, connection_id, joined, &mut stop).await;
}

async fn run_connection(
    websocket: WebSocketStream<TcpStream>,
    state: Arc<Mutex<RelayState>>,
    auth: AuthContext,
    connection_id: String,
    mut joined: JoinedRoom,
    stop: &mut watch::Receiver<bool>,
) {
    let (mut sink, mut stream) = websocket.split();
    let welcome = server_control(
        "welcome",
        serde_json::json!({ "roomId": auth.room_id, "connectionId": connection_id }),
    );
    if sink.send(Message::text(welcome)).await.is_err() {
        leave_room(&state, &auth.room_id, &connection_id);
        return;
    }
    for message in joined.replay.drain(..) {
        if sink.send(message).await.is_err() {
            leave_room(&state, &auth.room_id, &connection_id);
            return;
        }
    }
    let ready = server_control(
        "ready",
        serde_json::json!({ "documentVersion": joined.document_version }),
    );
    if sink.send(Message::text(ready)).await.is_err() {
        leave_room(&state, &auth.room_id, &connection_id);
        return;
    }

    let mut rate = RateLimiter::new();
    loop {
        tokio::select! {
            changed = stop.changed() => {
                if changed.is_err() || *stop.borrow() {
                    let _ = sink.send(close_message(CloseCode::Restart, "Relay host stopped")).await;
                    break;
                }
            }
            incoming = stream.next() => {
                let Some(incoming) = incoming else { break; };
                let message = match incoming {
                    Ok(message) => message,
                    Err(_) => break,
                };
                if !rate.check(message.len()) {
                    let _ = sink.send(Message::text(server_error("Rate limit exceeded"))).await;
                    let _ = sink.send(close_message(CloseCode::Policy, "Rate limit exceeded")).await;
                    break;
                }
                match handle_client_message(&state, &auth, &connection_id, message) {
                    Ok(Some(direct)) => {
                        if sink.send(direct).await.is_err() { break; }
                    }
                    Ok(None) => {}
                    Err(error) => {
                        let reason = protocol_error_message(&error);
                        let _ = sink.send(Message::text(server_error(reason))).await;
                        let _ = sink.send(close_message(CloseCode::Protocol, reason)).await;
                        break;
                    }
                }
            }
            outgoing = joined.receiver.recv() => {
                match outgoing {
                    Ok(outgoing) => {
                        if outgoing.skip_origin && outgoing.origin == connection_id { continue; }
                        if sink.send(outgoing.message).await.is_err() { break; }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        let _ = sink.send(close_message(CloseCode::Again, "Client fell behind; reconnect to replay")).await;
                        break;
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
        }
    }
    leave_room(&state, &auth.room_id, &connection_id);
}

fn handle_client_message(
    state: &Arc<Mutex<RelayState>>,
    auth: &AuthContext,
    connection_id: &str,
    message: Message,
) -> Result<Option<Message>, ProtocolError> {
    match message {
        Message::Binary(bytes) => handle_binary_frame(state, auth, connection_id, bytes.to_vec()),
        Message::Text(text) => {
            if text.len() > MAX_CONTROL_BYTES {
                return Err(ProtocolError::InvalidFrame("Control message is too large"));
            }
            let control: ClientControl = serde_json::from_str(text.as_str())
                .map_err(|_| ProtocolError::InvalidFrame("Invalid control message"))?;
            match control {
                ClientControl::PresenceRegister { client_id } => {
                    let mut state = state
                        .lock()
                        .map_err(|_| ProtocolError::InvalidFrame("Relay state is unavailable"))?;
                    let room = state
                        .rooms
                        .get_mut(&auth.room_id)
                        .ok_or(ProtocolError::RoomMissing)?;
                    room.participants
                        .insert(connection_id.to_string(), client_id);
                }
            }
            Ok(None)
        }
        Message::Ping(payload) => Ok(Some(Message::Pong(payload))),
        Message::Pong(_) | Message::Close(_) => Ok(None),
        Message::Frame(_) => Err(ProtocolError::InvalidFrame("Raw frames are not supported")),
    }
}

fn handle_binary_frame(
    state: &Arc<Mutex<RelayState>>,
    auth: &AuthContext,
    connection_id: &str,
    frame: Vec<u8>,
) -> Result<Option<Message>, ProtocolError> {
    if frame.len() < 2 || frame.len() > MAX_MESSAGE_BYTES {
        return Err(ProtocolError::InvalidFrame("Invalid binary message size"));
    }
    let kind = frame[0];
    let mut state = state
        .lock()
        .map_err(|_| ProtocolError::InvalidFrame("Relay state is unavailable"))?;
    let room = state
        .rooms
        .get_mut(&auth.room_id)
        .ok_or(ProtocolError::RoomMissing)?;

    match kind {
        FRAME_DOCUMENT_UPDATE => {
            let payload = frame[1..].to_vec();
            if payload.len().saturating_add(9) > MAX_MESSAGE_BYTES {
                return Err(ProtocolError::InvalidFrame(
                    "Document update is too large for a versioned relay frame",
                ));
            }
            match room.apply_update(payload) {
                Ok(mut outbound) => {
                    outbound.origin = connection_id.to_string();
                    let _ = room.outbound.send(outbound);
                    Ok(None)
                }
                Err(ProtocolError::SnapshotRequired) => Ok(Some(Message::text(server_control(
                    "snapshot-required",
                    serde_json::json!({ "documentVersion": room.document_version }),
                )))),
                Err(error) => Err(error),
            }
        }
        FRAME_AWARENESS_UPDATE => {
            if frame.len() > MAX_AWARENESS_BYTES {
                return Err(ProtocolError::InvalidFrame(
                    "Awareness message is too large",
                ));
            }
            room.awareness
                .insert(connection_id.to_string(), frame.clone());
            let _ = room.outbound.send(BroadcastMessage {
                origin: connection_id.to_string(),
                skip_origin: true,
                message: Message::binary(frame),
            });
            Ok(None)
        }
        FRAME_DOCUMENT_SNAPSHOT => {
            if frame.len() <= 9 {
                return Err(ProtocolError::InvalidFrame(
                    "Snapshot has no document update",
                ));
            }
            let base_version = u64::from_be_bytes(
                frame[1..9]
                    .try_into()
                    .map_err(|_| ProtocolError::InvalidFrame("Invalid snapshot version"))?,
            );
            match room.apply_snapshot(base_version, frame[9..].to_vec()) {
                Ok(mut outbound) => {
                    outbound.origin = connection_id.to_string();
                    let _ = room.outbound.send(outbound);
                    Ok(None)
                }
                Err(ProtocolError::StaleSnapshot(version)) => {
                    Ok(Some(Message::text(server_control(
                        "snapshot-rejected",
                        serde_json::json!({ "documentVersion": version }),
                    ))))
                }
                Err(error) => Err(error),
            }
        }
        _ => Err(ProtocolError::InvalidFrame("Unsupported binary frame type")),
    }
}

fn join_room(
    state: &Arc<Mutex<RelayState>>,
    room_id: &str,
    connection_id: &str,
) -> Result<JoinedRoom, String> {
    let mut state = lock(state, "collaboration relay")?;
    let room = state
        .rooms
        .get_mut(room_id)
        .ok_or_else(|| "The collaboration room no longer exists.".to_string())?;
    if room.connections.len() >= MAX_CONNECTIONS_PER_ROOM {
        return Err(format!(
            "The collaboration room has reached its {MAX_CONNECTIONS_PER_ROOM}-client limit."
        ));
    }
    let receiver = room.outbound.subscribe();
    let replay = room.replay();
    let document_version = room.document_version;
    room.connections.insert(connection_id.to_string());
    Ok(JoinedRoom {
        receiver,
        replay,
        document_version,
    })
}

fn leave_room(state: &Arc<Mutex<RelayState>>, room_id: &str, connection_id: &str) {
    let Ok(mut state) = state.lock() else {
        return;
    };
    let Some(room) = state.rooms.get_mut(room_id) else {
        return;
    };
    room.connections.remove(connection_id);
    room.awareness.remove(connection_id);
    if let Some(client_id) = room.participants.remove(connection_id) {
        let control = server_control(
            "participant-left",
            serde_json::json!({ "clientId": client_id }),
        );
        let _ = room.outbound.send(BroadcastMessage {
            origin: connection_id.to_string(),
            skip_origin: true,
            message: Message::text(control),
        });
    }
}

fn authenticate_request(request: &Request, state: &RelayState) -> Option<AuthContext> {
    let path = request.uri().path();
    let mut parts = path.split('/').filter(|part| !part.is_empty());
    if parts.next()? != "collaboration" {
        return None;
    }
    let room_id = parts.next()?;
    if parts.next().is_some() || !is_lower_hex(room_id, 32) {
        return None;
    }
    let token = request
        .uri()
        .query()
        .and_then(|query| query_parameter(query, "token"))?;
    if !is_lower_hex(token, 64) {
        return None;
    }
    let room = state.rooms.get(room_id)?;
    let authenticated = room
        .tokens
        .iter()
        .any(|candidate| constant_time_eq(candidate.as_bytes(), token.as_bytes()));
    authenticated.then(|| AuthContext {
        room_id: room_id.to_string(),
    })
}

fn server_document_frame(kind: u8, version: u64, payload: &[u8]) -> Vec<u8> {
    let mut frame = Vec::with_capacity(9 + payload.len());
    frame.push(kind);
    frame.extend_from_slice(&version.to_be_bytes());
    frame.extend_from_slice(payload);
    frame
}

fn server_control(kind: &str, fields: serde_json::Value) -> String {
    let mut object = match fields {
        serde_json::Value::Object(object) => object,
        _ => serde_json::Map::new(),
    };
    object.insert(
        "type".to_string(),
        serde_json::Value::String(kind.to_string()),
    );
    serde_json::Value::Object(object).to_string()
}

fn server_error(message: &str) -> String {
    server_control("error", serde_json::json!({ "message": message }))
}

fn protocol_error_message(error: &ProtocolError) -> &'static str {
    match error {
        ProtocolError::InvalidFrame(message) => message,
        ProtocolError::SnapshotRequired => "A compact document snapshot is required",
        ProtocolError::StaleSnapshot(_) => "The document snapshot is stale",
        ProtocolError::RoomMissing => "The collaboration room no longer exists",
    }
}

fn close_message(code: CloseCode, reason: &'static str) -> Message {
    Message::Close(Some(CloseFrame {
        code,
        reason: reason.into(),
    }))
}

async fn close_socket(
    mut websocket: WebSocketStream<TcpStream>,
    code: CloseCode,
    reason: &'static str,
) {
    let _ = websocket.send(close_message(code, reason)).await;
}

fn handshake_error(status: StatusCode, message: &str) -> ErrorResponse {
    let mut response = ErrorResponse::new(Some(message.to_string()));
    *response.status_mut() = status;
    response
}

fn build_invite(
    advertised_host: &str,
    port: u16,
    room_id: &str,
    room_name: &str,
    token: &str,
    bind_address: IpAddr,
) -> CollaborationInvite {
    let host = format_url_host(advertised_host);
    let relay_url = format!("ws://{host}:{port}/collaboration/{room_id}?token={token}");
    CollaborationInvite {
        invite_url: relay_url.clone(),
        relay_url,
        room_id: room_id.to_string(),
        room_name: room_name.to_string(),
        scope: if bind_address.is_loopback() {
            "local"
        } else {
            "lan"
        },
    }
}

fn create_room_on_host(
    handle: &HostHandle,
    room_name: Option<&str>,
    advertised_host: Option<&str>,
) -> Result<CollaborationInvite, String> {
    let advertised = match advertised_host {
        Some(value) => validate_advertised_host(Some(value), handle.bind_address)?,
        None => handle.advertised_host.clone(),
    };
    let room_id = random_hex(16)?;
    let token = random_hex(32)?;
    let room_name = sanitize_room_name(room_name.unwrap_or("Axoli workspace"))?;
    let mut state = lock(&handle.state, "collaboration relay")?;
    if state.rooms.len() >= MAX_ROOMS {
        return Err(format!(
            "The in-app relay already hosts the maximum of {MAX_ROOMS} rooms."
        ));
    }
    state
        .rooms
        .insert(room_id.clone(), Room::new(room_name.clone(), token.clone()));
    Ok(build_invite(
        &advertised,
        handle.local_address.port(),
        &room_id,
        &room_name,
        &token,
        handle.bind_address,
    ))
}

fn inactive_status() -> CollaborationHostStatus {
    CollaborationHostStatus {
        running: false,
        bind_address: None,
        port: None,
        advertised_host: None,
        started_at: None,
        rooms: Vec::new(),
        last_error: None,
    }
}

fn host_slot() -> Result<MutexGuard<'static, Option<HostHandle>>, String> {
    HOST.get_or_init(|| Mutex::new(None))
        .lock()
        .map_err(|_| "The collaboration host state is unavailable.".to_string())
}

fn lock<'a, T>(mutex: &'a Mutex<T>, label: &str) -> Result<MutexGuard<'a, T>, String> {
    mutex
        .lock()
        .map_err(|_| format!("The {label} state is unavailable."))
}

fn parse_bind_address(value: &str) -> Result<IpAddr, String> {
    value
        .trim()
        .parse::<IpAddr>()
        .map_err(|_| "bindAddress must be a numeric local IP address.".to_string())
}

fn validate_advertised_host(value: Option<&str>, bind_address: IpAddr) -> Result<String, String> {
    let supplied = value.map(str::trim).filter(|value| !value.is_empty());
    if supplied.is_none() && bind_address.is_unspecified() {
        return Err(
            "advertisedHost is required when binding to 0.0.0.0 or :: for LAN testing.".to_string(),
        );
    }
    let host = supplied
        .map(str::to_string)
        .unwrap_or_else(|| bind_address.to_string());
    let unbracketed = host.trim_matches(['[', ']']);
    let valid = unbracketed.parse::<IpAddr>().is_ok()
        || (unbracketed.len() <= 253
            && unbracketed.split('.').all(|part| {
                !part.is_empty()
                    && part.len() <= 63
                    && !part.starts_with('-')
                    && !part.ends_with('-')
                    && part
                        .chars()
                        .all(|character| character.is_ascii_alphanumeric() || character == '-')
            }));
    if !valid {
        return Err(
            "advertisedHost must be an IP address or hostname without a scheme or path."
                .to_string(),
        );
    }
    Ok(unbracketed.to_string())
}

fn sanitize_room_name(value: &str) -> Result<String, String> {
    let name = value.trim();
    if name.is_empty() || name.len() > 128 || name.chars().any(char::is_control) {
        return Err("roomName must contain 1-128 printable characters.".to_string());
    }
    Ok(name.to_string())
}

fn format_url_host(host: &str) -> String {
    if host.contains(':') {
        format!("[{}]", host.trim_matches(['[', ']']))
    } else {
        host.to_string()
    }
}

fn random_hex(bytes: usize) -> Result<String, String> {
    let mut random = vec![0u8; bytes];
    getrandom::fill(&mut random)
        .map_err(|error| format!("Cannot obtain secure randomness for an invite: {error}"))?;
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes * 2);
    for byte in random {
        output.push(HEX[(byte >> 4) as usize] as char);
        output.push(HEX[(byte & 0x0f) as usize] as char);
    }
    Ok(output)
}

fn query_parameter<'a>(query: &'a str, expected: &str) -> Option<&'a str> {
    query.split('&').find_map(|part| {
        let (key, value) = part.split_once('=')?;
        (key == expected).then_some(value)
    })
}

fn is_lower_hex(value: &str, expected_length: usize) -> bool {
    value.len() == expected_length
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    let mut difference = 0u8;
    for (left, right) in left.iter().zip(right) {
        difference |= left ^ right;
    }
    difference == 0
}

fn unix_time() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::time::timeout;
    use tokio_tungstenite::client_async;

    fn relay_with_rooms() -> (RelayState, String, String, String) {
        let room_a = "a".repeat(32);
        let room_b = "b".repeat(32);
        let token_a = "1".repeat(64);
        let token_b = "2".repeat(64);
        let state = RelayState {
            rooms: HashMap::from([
                (room_a.clone(), Room::new("A".to_string(), token_a.clone())),
                (room_b.clone(), Room::new("B".to_string(), token_b)),
            ]),
        };
        (state, room_a, room_b, token_a)
    }

    fn request(path: &str) -> Request {
        Request::builder()
            .uri(path)
            .body(())
            .expect("valid test request")
    }

    #[test]
    fn invite_tokens_use_operating_system_randomness_and_expected_strength() {
        let first = random_hex(32).expect("secure token");
        let second = random_hex(32).expect("secure token");
        assert!(is_lower_hex(&first, 64));
        assert!(is_lower_hex(&second, 64));
        assert_ne!(first, second);
    }

    #[test]
    fn authentication_keeps_room_tokens_isolated() {
        let (state, room_a, room_b, token_a) = relay_with_rooms();
        let valid = request(&format!("/collaboration/{room_a}?token={token_a}"));
        assert_eq!(
            authenticate_request(&valid, &state)
                .expect("room A token accepted")
                .room_id,
            room_a
        );

        let cross_room = request(&format!("/collaboration/{room_b}?token={token_a}"));
        assert!(authenticate_request(&cross_room, &state).is_none());
        let missing = request(&format!("/collaboration/{room_a}"));
        assert!(authenticate_request(&missing, &state).is_none());
    }

    #[test]
    fn stale_snapshot_cannot_discard_newer_updates() {
        let mut room = Room::new("Test".to_string(), "f".repeat(64));
        room.apply_update(vec![1, 2, 3]).expect("first update");
        assert_eq!(room.document_version, 1);
        assert!(matches!(
            room.apply_snapshot(0, vec![9]),
            Err(ProtocolError::StaleSnapshot(1))
        ));
        assert_eq!(room.updates.len(), 1);

        room.apply_snapshot(1, vec![1, 2, 3, 9])
            .expect("causal snapshot");
        assert_eq!(room.document_version, 2);
        assert!(room.updates.is_empty());
        assert_eq!(
            room.snapshot
                .as_ref()
                .map(|snapshot| snapshot.payload.len()),
            Some(4)
        );
    }

    #[test]
    fn server_document_frames_include_monotonic_version() {
        let frame = server_document_frame(FRAME_DOCUMENT_UPDATE, 42, &[7, 8]);
        assert_eq!(frame[0], FRAME_DOCUMENT_UPDATE);
        assert_eq!(u64::from_be_bytes(frame[1..9].try_into().unwrap()), 42);
        assert_eq!(&frame[9..], &[7, 8]);
    }

    #[test]
    fn rate_limiter_rejects_message_bursts_and_large_byte_volume() {
        let mut messages = RateLimiter::new();
        for _ in 0..MAX_MESSAGES_PER_SECOND {
            assert!(messages.check(1));
        }
        assert!(!messages.check(1));

        let mut bytes = RateLimiter::new();
        assert!(bytes.check(MAX_BYTES_PER_SECOND));
        assert!(!bytes.check(1));
    }

    #[test]
    fn lan_wildcard_requires_an_explicit_advertised_host() {
        assert!(validate_advertised_host(None, "0.0.0.0".parse().unwrap()).is_err());
        assert_eq!(
            validate_advertised_host(Some("192.168.1.40"), "0.0.0.0".parse().unwrap())
                .expect("LAN host"),
            "192.168.1.40"
        );
        assert!(
            validate_advertised_host(Some("http://host/path"), "127.0.0.1".parse().unwrap())
                .is_err()
        );
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn authenticated_clients_exchange_live_document_updates() {
        let room_id = "c".repeat(32);
        let token = "3".repeat(64);
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("loopback relay listener");
        let address = listener.local_addr().expect("relay address");
        let state = Arc::new(Mutex::new(RelayState {
            rooms: HashMap::from([(
                room_id.clone(),
                Room::new("Live test".to_string(), token.clone()),
            )]),
        }));
        let last_error = Arc::new(Mutex::new(None));
        let (stop_tx, stop_rx) = watch::channel(false);
        let relay = tokio::spawn(run_relay(listener, state, last_error, stop_rx));
        let url = format!("ws://{address}/collaboration/{room_id}?token={token}");

        let first_stream = TcpStream::connect(address)
            .await
            .expect("first relay connection");
        let (mut first, _) = client_async(url.as_str(), first_stream)
            .await
            .expect("first authenticated websocket");
        let second_stream = TcpStream::connect(address)
            .await
            .expect("second relay connection");
        let (mut second, _) = client_async(url.as_str(), second_stream)
            .await
            .expect("second authenticated websocket");

        wait_for_ready(&mut first).await;
        wait_for_ready(&mut second).await;
        first
            .send(Message::binary(vec![
                FRAME_DOCUMENT_UPDATE,
                0x11,
                0x22,
                0x33,
            ]))
            .await
            .expect("send document update");

        let received = timeout(Duration::from_secs(2), async {
            loop {
                let message = second
                    .next()
                    .await
                    .expect("second socket remains open")
                    .expect("valid relay message");
                if let Message::Binary(bytes) = message {
                    break bytes;
                }
            }
        })
        .await
        .expect("live update arrives before timeout");
        assert_eq!(received[0], FRAME_DOCUMENT_UPDATE);
        assert_eq!(u64::from_be_bytes(received[1..9].try_into().unwrap()), 1);
        assert_eq!(&received[9..], &[0x11, 0x22, 0x33]);

        let _ = stop_tx.send(true);
        relay.await.expect("relay task stops cleanly");
    }

    async fn wait_for_ready(socket: &mut WebSocketStream<TcpStream>) {
        timeout(Duration::from_secs(2), async {
            loop {
                let message = socket
                    .next()
                    .await
                    .expect("socket remains open")
                    .expect("valid relay message");
                if let Message::Text(text) = message {
                    let value: serde_json::Value =
                        serde_json::from_str(text.as_str()).expect("control frame JSON");
                    if value.get("type").and_then(serde_json::Value::as_str) == Some("ready") {
                        break;
                    }
                }
            }
        })
        .await
        .expect("relay becomes ready before timeout");
    }
}
