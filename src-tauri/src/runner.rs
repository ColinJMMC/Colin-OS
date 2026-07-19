use crate::workspace::{
    display_path, prepare_workspace, resolve_project_dir, safe_relative_path,
    strip_windows_verbatim_prefix, unix_timestamp, write_json_atomic, ProjectFile, WorkspaceSpec,
};
use crate::{REQUIRED_JAVA_MAJOR, SUPPORTED_MINECRAFT_VERSION, SUPPORTED_NEOFORGE_VERSION};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::env;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};
use tauri::Emitter;

#[cfg(unix)]
use std::os::unix::process::CommandExt;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;
#[cfg(target_os = "windows")]
const CREATE_NEW_PROCESS_GROUP: u32 = 0x00000200;

const DEFAULT_USERNAME: &str = "Dev";
const DEFAULT_ACCOUNT_UUID: &str = "8667ba71-b85a-4004-afb4-3e7c7b8c3d16";
const MIN_MEMORY_MB: u32 = 512;
const MAX_MEMORY_MB: u32 = 32 * 1024;
const LOG_TAIL_LIMIT: u64 = 256 * 1024;
const MONITOR_INTERVAL: Duration = Duration::from_millis(500);
const STARTUP_GRACE: Duration = Duration::from_millis(400);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RunProject {
    name: String,
    mod_id: String,
    package_name: String,
    loader: String,
    minecraft_version: String,
    neo_forge_version: String,
    command: String,
    game_dir: String,
    memory_mb: u32,
    project_dir: String,
    files: Vec<ProjectFile>,
    #[serde(default)]
    username: Option<String>,
    #[serde(default)]
    account_name: Option<String>,
    #[serde(default)]
    account_uuid: Option<String>,
    #[serde(default)]
    account_mode: Option<String>,
    #[serde(default)]
    java_home: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RunLaunchResult {
    status: String,
    pid: u32,
    command: String,
    project_dir: String,
    java_home: String,
    java_major: u32,
    java_source: String,
    username: String,
    account_uuid: String,
    memory_xms: String,
    memory_xmx: String,
    log_file: String,
    status_file: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RunStateSnapshot {
    status_json: String,
    log: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StopRunResult {
    status: String,
    pid: Option<u32>,
    project_dir: String,
    message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunStatus {
    status: String,
    pid: Option<u32>,
    exit_code: Option<i32>,
    message: String,
    command: String,
    project_dir: String,
    java_home: String,
    java_major: Option<u32>,
    minecraft_version: String,
    neo_forge_version: String,
    username: String,
    xms: String,
    xmx: String,
    readiness_source: Option<String>,
    updated_at: String,
}

#[derive(Debug, Clone, Copy)]
struct MemoryConfig {
    initial_mb: u32,
    maximum_mb: u32,
}

#[derive(Debug, Clone)]
struct JavaCandidate {
    label: String,
    home: PathBuf,
    major: u32,
}

#[derive(Debug, Clone)]
struct JavaSelection {
    label: String,
    home: PathBuf,
    major: u32,
}

#[tauri::command]
pub(crate) fn run_minecraft_client(project: RunProject) -> Result<RunLaunchResult, String> {
    validate_run_target(&project)?;
    let project_dir = resolve_project_dir(&project.project_dir)?;
    fs::create_dir_all(&project_dir).map_err(|error| {
        format!(
            "Cannot create NeoForge workspace '{}': {error}",
            project_dir.display()
        )
    })?;
    let game_dir = safe_relative_path(&project.game_dir)
        .map_err(|error| format!("Invalid test game directory: {error}"))?;
    let memory = memory_config(project.memory_mb);
    let username = configured_username(
        project
            .account_name
            .as_deref()
            .or(project.username.as_deref()),
    );
    let account_uuid = configured_account_uuid(project.account_uuid.as_deref());
    let account_mode = configured_account_mode(project.account_mode.as_deref());
    let command_text = normalized_run_command(&project.command);

    let axoli_dir = project_dir.join(".axoli");
    fs::create_dir_all(&axoli_dir).map_err(|error| {
        format!(
            "Cannot create Axoli runtime directory '{}': {error}",
            axoli_dir.display()
        )
    })?;
    let log_path = axoli_dir.join("run.log");
    let status_path = axoli_dir.join("run-status.json");
    let lock_path = axoli_dir.join("run.lock");
    let mut lock_file = Some(acquire_run_lock(&lock_path, &status_path)?);

    if let Err(error) = initialize_log(&log_path) {
        release_run_lock(lock_file.take().expect("run lock is present"), &lock_path);
        return Err(error);
    }

    let launch = (|| {
        append_log(
            &log_path,
            "axoli",
            &format!(
                "Fixed target: Minecraft {SUPPORTED_MINECRAFT_VERSION} / NeoForge {SUPPORTED_NEOFORGE_VERSION} (requested: Minecraft {} / NeoForge {})",
                project.minecraft_version, project.neo_forge_version
            ),
        );
        if !project.command.trim().is_empty() && project.command.trim() != command_text {
            append_log(
                &log_path,
                "axoli",
                &format!(
                    "Requested command '{}' was normalized to the fixed Gradle wrapper runClient lifecycle",
                    project.command.trim()
                ),
            );
        }

        let spec = WorkspaceSpec {
            name: &project.name,
            mod_id: &project.mod_id,
            package_name: &project.package_name,
            game_dir: &game_dir,
            memory_mb: memory.maximum_mb,
        };
        prepare_workspace(&project_dir, &spec, &project.files)?;

        let game_dir_path = project_dir.join(&game_dir);
        let java = find_java_home(project.java_home.as_deref())?;
        append_log(
            &log_path,
            "axoli",
            &format!("Preparing {} client for {}", project.loader, project.name),
        );
        append_log(
            &log_path,
            "axoli",
            &format!("Workspace: {}", project_dir.display()),
        );
        append_log(&log_path, "axoli", &format!("Command: {command_text}"));
        append_log(
            &log_path,
            "axoli",
            &format!(
                "Java: {} (major {}, source: {})",
                java.home.display(),
                java.major,
                java.label
            ),
        );
        append_log(
            &log_path,
            "axoli",
            &format!("Dev account: {username} ({account_uuid}, {account_mode})"),
        );
        append_log(
            &log_path,
            "axoli",
            &format!(
                "JVM memory: -Xms{}M -Xmx{}M",
                memory.initial_mb, memory.maximum_mb
            ),
        );

        let mut status = new_run_status(
            "starting",
            "Preparing the Gradle wrapper process",
            None,
            &command_text,
            &project_dir,
            Some(&java),
            &username,
            memory,
        );
        write_run_status(&status_path, &status)?;

        let mut command = build_wrapper_command(&project_dir, &java)?;
        cleanup_gradle_environment(&mut command);
        configure_command_environment(
            &mut command,
            &project,
            &project_dir,
            &game_dir_path,
            &java.home,
            &username,
            &account_uuid,
            &account_mode,
            memory,
        );
        let stdout = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
            .map_err(|error| format!("Cannot attach Gradle stdout to run.log: {error}"))?;
        let stderr = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
            .map_err(|error| format!("Cannot attach Gradle stderr to run.log: {error}"))?;
        command
            .current_dir(&project_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::from(stdout))
            .stderr(Stdio::from(stderr));
        hide_windows_console(&mut command);

        let baseline_windows = minecraft_window_handles();
        let mut child = command.spawn().map_err(|error| {
            format!(
                "Could not start the Gradle wrapper with Java {} in '{}': {error}",
                java.major,
                project_dir.display()
            )
        })?;
        let pid = child.id();
        let persist_pid = (|| {
            let lock = lock_file
                .as_mut()
                .expect("run lock is held until monitor starts");
            lock.set_len(0)?;
            lock.rewind()?;
            writeln!(lock, "{pid}")?;
            lock.sync_all()
        })();
        if let Err(error) = persist_pid {
            terminate_child(&mut child);
            return Err(format!("Cannot persist run lock PID {pid}: {error}"));
        }

        status.status = "running".to_string();
        status.pid = Some(pid);
        status.message = "Gradle wrapper process started; waiting for Minecraft".to_string();
        status.updated_at = unix_timestamp();
        if let Err(error) = write_run_status(&status_path, &status) {
            terminate_child(&mut child);
            return Err(error);
        }
        append_log(
            &log_path,
            "axoli",
            &format!("Gradle wrapper process started with PID {pid}"),
        );

        thread::sleep(STARTUP_GRACE);
        let initial_state = match child.try_wait() {
            Ok(state) => state,
            Err(error) => {
                terminate_child(&mut child);
                return Err(format!("Could not inspect the Gradle process: {error}"));
            }
        };
        if let Some(exit_status) = initial_state {
            let output = read_tail(&log_path, LOG_TAIL_LIMIT).unwrap_or_default();
            let diagnostic = decode_gradle_error(&output, exit_status.success());
            status.status = if exit_status.success() {
                "completed".to_string()
            } else {
                "failed".to_string()
            };
            status.exit_code = exit_status.code();
            status.message = diagnostic.clone();
            status.updated_at = unix_timestamp();
            write_run_status(&status_path, &status)?;
            return Err(format!(
                "Gradle exited before Minecraft could start (exit code {}): {diagnostic}",
                format_exit_code(exit_status.code())
            ));
        }

        let monitor_status = status_path.clone();
        let monitor_log = log_path.clone();
        let monitor_game_log = game_dir_path.join("logs/latest.log");
        let monitor_lock = lock_path.clone();
        let monitor_stop_request = axoli_dir.join("run.stop");
        let monitor_status_value = status.clone();
        let monitor_lock_file = lock_file.take().expect("run lock transfers to the monitor");
        let monitor = thread::Builder::new()
            .name(format!("axoli-run-{pid}"))
            .spawn(move || {
                monitor_run(
                    child,
                    monitor_status_value,
                    monitor_status,
                    monitor_log,
                    monitor_game_log,
                    monitor_lock,
                    monitor_stop_request,
                    monitor_lock_file,
                    baseline_windows,
                );
            });
        if let Err(error) = monitor {
            append_log(
                &log_path,
                "axoli-error",
                &format!(
                    "Run monitor thread could not start ({error}); the detached process remains tracked by PID {pid} and read_run_state will reconcile it"
                ),
            );
        }

        Ok(RunLaunchResult {
            status: "running".to_string(),
            pid,
            command: command_text.clone(),
            project_dir: display_path(&project_dir),
            java_home: display_path(&java.home),
            java_major: java.major,
            java_source: java.label,
            username: username.clone(),
            account_uuid,
            memory_xms: format!("-Xms{}M", memory.initial_mb),
            memory_xmx: format!("-Xmx{}M", memory.maximum_mb),
            log_file: display_path(&log_path),
            status_file: display_path(&status_path),
        })
    })();

    if let Err(error) = &launch {
        append_log(&log_path, "axoli-error", error);
        let mut status = read_status(&status_path).unwrap_or_else(|| {
            new_run_status(
                "failed",
                error,
                None,
                &command_text,
                &project_dir,
                None,
                &username,
                memory,
            )
        });
        status.status = "failed".to_string();
        status.message = error.clone();
        status.updated_at = unix_timestamp();
        let _ = write_run_status(&status_path, &status);
        if let Some(lock_file) = lock_file.take() {
            release_run_lock(lock_file, &lock_path);
        } else {
            let _ = fs::remove_file(&lock_path);
        }
    }
    launch
}

#[tauri::command]
pub(crate) fn read_run_state(project_dir: String) -> Result<RunStateSnapshot, String> {
    let project_dir = resolve_project_dir(&project_dir)?;
    let axoli_dir = project_dir.join(".axoli");
    let status_path = axoli_dir.join("run-status.json");
    let log_path = axoli_dir.join("run.log");

    reconcile_stale_status(&status_path, &log_path, &axoli_dir.join("run.lock"));
    let status_json = fs::read_to_string(&status_path).unwrap_or_default();
    let log = read_tail(&log_path, LOG_TAIL_LIMIT).unwrap_or_default();
    Ok(RunStateSnapshot { status_json, log })
}

#[tauri::command]
pub(crate) fn stop_minecraft_client(
    app: tauri::AppHandle,
    project_dir: String,
) -> Result<StopRunResult, String> {
    let result = stop_minecraft_client_inner(&project_dir)?;
    app.emit("minecraft-run-status", &result).map_err(|error| {
        format!("Minecraft stopped, but its status event could not be emitted: {error}")
    })?;
    Ok(result)
}

fn stop_minecraft_client_inner(project_dir: &str) -> Result<StopRunResult, String> {
    let project_dir = resolve_project_dir(project_dir)?;
    let axoli_dir = project_dir.join(".axoli");
    let status_path = axoli_dir.join("run-status.json");
    let log_path = axoli_dir.join("run.log");
    let lock_path = axoli_dir.join("run.lock");
    let stop_request_path = axoli_dir.join("run.stop");
    let mut status = read_status(&status_path);
    let pid = status
        .as_ref()
        .and_then(|value| value.pid)
        .or_else(|| read_lock_pid(&lock_path));

    if let Some(pid) = pid.filter(|pid| is_process_running(*pid)) {
        fs::create_dir_all(&axoli_dir).map_err(|error| {
            format!(
                "Cannot access Axoli runtime directory '{}': {error}",
                axoli_dir.display()
            )
        })?;
        File::create(&stop_request_path)
            .and_then(|file| file.sync_all())
            .map_err(|error| format!("Cannot request Minecraft shutdown: {error}"))?;
        append_log(
            &log_path,
            "axoli",
            &format!("Stopping Minecraft dev client process tree for PID {pid}"),
        );

        if let Err(error) = terminate_process_tree(pid) {
            let _ = fs::remove_file(&stop_request_path);
            return Err(error);
        }
        if !wait_for_process_exit(pid, Duration::from_secs(10)) {
            return Err(format!(
                "Minecraft process tree for PID {pid} did not stop within ten seconds"
            ));
        }

        // The monitor normally releases this lock. Waiting briefly avoids racing
        // a new run against the old monitor's final status write.
        let deadline = Instant::now() + Duration::from_secs(3);
        while lock_path.exists() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(50));
        }
    }

    if let Some(value) = status.as_mut() {
        mark_run_stopped(value);
        write_run_status(&status_path, value)?;
    }
    if pid.is_none_or(|pid| !is_process_running(pid)) {
        let _ = fs::remove_file(&lock_path);
        let _ = fs::remove_file(&stop_request_path);
    }
    append_log(&log_path, "axoli", "Minecraft dev client stopped by user");

    Ok(StopRunResult {
        status: "stopped".to_string(),
        pid,
        project_dir: display_path(&project_dir),
        message: "Minecraft dev client stopped by user".to_string(),
    })
}

fn validate_run_target(project: &RunProject) -> Result<(), String> {
    if !project.loader.eq_ignore_ascii_case("neoforge") {
        return Err(format!(
            "Axoli v1 runClient supports NeoForge only; received loader '{}'",
            project.loader
        ));
    }
    Ok(())
}

fn normalized_run_command(_requested: &str) -> String {
    if cfg!(target_os = "windows") {
        "gradlew.bat --console=plain runClient".to_string()
    } else {
        "./gradlew --console=plain runClient".to_string()
    }
}

fn build_wrapper_command(project_dir: &Path, java: &JavaSelection) -> Result<Command, String> {
    let wrapper_jar = project_dir.join("gradle/wrapper/gradle-wrapper.jar");
    if !wrapper_jar.is_file() {
        return Err(format!(
            "Gradle wrapper is incomplete; expected '{}'",
            wrapper_jar.display()
        ));
    }
    let java_executable = java_executable(&java.home);
    if !java_executable.is_file() {
        return Err(format!(
            "Selected Java {} executable disappeared: '{}'",
            java.major,
            java_executable.display()
        ));
    }
    let java_path = display_path(&java.home).replace('\\', "/");
    let mut command = Command::new(java_executable);
    command
        .arg("-Xms64m")
        .arg("-Xmx256m")
        .arg("-Dfile.encoding=UTF-8")
        .arg("-Duser.language=en")
        .arg("-Dorg.gradle.appname=gradlew")
        .arg("-jar")
        .arg(wrapper_jar)
        .arg("--console=plain")
        .arg("--stacktrace")
        .arg("-Porg.gradle.java.installations.auto-detect=false")
        .arg(format!("-Porg.gradle.java.installations.paths={java_path}"))
        .arg("runClient");
    Ok(command)
}

#[allow(clippy::too_many_arguments)]
fn monitor_run(
    mut child: Child,
    mut status: RunStatus,
    status_path: PathBuf,
    log_path: PathBuf,
    game_log_path: PathBuf,
    lock_path: PathBuf,
    stop_request_path: PathBuf,
    lock_file: File,
    baseline_windows: HashSet<isize>,
) {
    let started = Instant::now();
    let mut ready = false;
    let exit_status = loop {
        match child.try_wait() {
            Ok(Some(exit_status)) => break Ok(exit_status),
            Ok(None) => {
                if !ready {
                    if let Some(source) = detect_readiness(
                        &log_path,
                        &game_log_path,
                        status.pid.unwrap_or_default(),
                        &baseline_windows,
                    ) {
                        ready = true;
                        status.status = "client_ready".to_string();
                        status.message = format!(
                            "Minecraft dev client is ready ({})",
                            readiness_description(&source)
                        );
                        status.readiness_source = Some(source.clone());
                        status.updated_at = unix_timestamp();
                        append_log(
                            &log_path,
                            "axoli",
                            &format!("Minecraft readiness detected via {source}"),
                        );
                        if let Err(error) = write_run_status(&status_path, &status) {
                            append_log(&log_path, "axoli-error", &error);
                        }
                    } else if started.elapsed() > Duration::from_secs(10 * 60)
                        && status.message != "Minecraft is still starting; first dependency download can take longer than ten minutes"
                    {
                        status.message = "Minecraft is still starting; first dependency download can take longer than ten minutes".to_string();
                        status.updated_at = unix_timestamp();
                        let _ = write_run_status(&status_path, &status);
                    }
                }
                thread::sleep(MONITOR_INTERVAL);
            }
            Err(error) => break Err(error),
        }
    };

    let output = format!(
        "{}\n{}",
        read_tail(&log_path, LOG_TAIL_LIMIT).unwrap_or_default(),
        read_tail(&game_log_path, LOG_TAIL_LIMIT).unwrap_or_default()
    );
    if stop_request_path.exists() {
        mark_run_stopped(&mut status);
    } else {
        match exit_status {
            Ok(exit_status) => {
                let succeeded = exit_status.success() && !minecraft_crashed(&output);
                let diagnostic = decode_gradle_error(&output, succeeded);
                status.status = if succeeded {
                    "completed".to_string()
                } else {
                    "failed".to_string()
                };
                status.exit_code = exit_status.code();
                status.message = diagnostic;
            }
            Err(error) => {
                status.status = "failed".to_string();
                status.message = format!("Could not inspect the Gradle process: {error}");
            }
        }
    }
    status.updated_at = unix_timestamp();
    append_log(
        &log_path,
        "axoli",
        &format!("Run finished: {} - {}", status.status, status.message),
    );
    if let Err(error) = write_run_status(&status_path, &status) {
        append_log(&log_path, "axoli-error", &error);
    }
    release_run_lock(lock_file, &lock_path);
    let _ = fs::remove_file(stop_request_path);
}

fn detect_readiness(
    run_log: &Path,
    game_log: &Path,
    pid: u32,
    baseline_windows: &HashSet<isize>,
) -> Option<String> {
    if pid == 0 || !is_process_running(pid) {
        return None;
    }
    #[cfg(target_os = "windows")]
    let _ = (run_log, game_log);
    #[cfg(not(target_os = "windows"))]
    {
        let run_output = read_tail(run_log, LOG_TAIL_LIMIT).unwrap_or_default();
        let game_output = read_tail(game_log, LOG_TAIL_LIMIT).unwrap_or_default();
        let combined = format!("{run_output}\n{game_output}");
        if readiness_from_logs(&combined) {
            return Some("minecraft-log+process".to_string());
        }
    }
    if let Some(title) = new_minecraft_window(baseline_windows) {
        return Some(format!("minecraft-window+process:{title}"));
    }
    None
}

#[cfg(any(not(target_os = "windows"), test))]
fn readiness_from_logs(output: &str) -> bool {
    let neoforge = output.contains("NeoForge mod loading")
        || output.contains("ModLauncher running:")
        || output.contains("NeoForgeClientDevLaunchHandler");
    let client = output.contains("Sound engine started")
        || (output.contains("Render thread")
            && output.contains("minecraft:textures/atlas/blocks.png-atlas"))
        || (output.contains("Setting user:") && output.contains("NeoForge mod loading"));
    neoforge && client
}

fn minecraft_crashed(output: &str) -> bool {
    output.contains("Mod loading failures have occurred")
        || output.contains("ModLoadingCrashException")
        || output.contains("Crash report saved to")
        || output.contains("The game crashed whilst")
        || output.contains("Description: Initializing game")
        || output.contains("Description: Mod loading error")
}

fn readiness_description(source: &str) -> &str {
    if source.starts_with("minecraft-window") {
        "Minecraft window and live Gradle process"
    } else {
        "Minecraft/NeoForge logs and live Gradle process"
    }
}

fn memory_config(memory_mb: u32) -> MemoryConfig {
    let maximum_mb = memory_mb.clamp(MIN_MEMORY_MB, MAX_MEMORY_MB);
    let initial_mb = (maximum_mb / 2).max(MIN_MEMORY_MB).min(maximum_mb);
    MemoryConfig {
        initial_mb,
        maximum_mb,
    }
}

fn configured_username(value: Option<&str>) -> String {
    let username = value.unwrap_or(DEFAULT_USERNAME).trim();
    let cleaned: String = username
        .chars()
        .filter(|character| character.is_ascii_alphanumeric() || *character == '_')
        .take(16)
        .collect();
    if cleaned.is_empty() {
        DEFAULT_USERNAME.to_string()
    } else {
        cleaned
    }
}

fn configured_account_uuid(_value: Option<&str>) -> String {
    DEFAULT_ACCOUNT_UUID.to_string()
}

fn configured_account_mode(_value: Option<&str>) -> String {
    "offline-dev".to_string()
}

#[allow(clippy::too_many_arguments)]
fn configure_command_environment(
    command: &mut Command,
    project: &RunProject,
    project_dir: &Path,
    game_dir: &Path,
    java_home: &Path,
    username: &str,
    account_uuid: &str,
    account_mode: &str,
    memory: MemoryConfig,
) {
    let jvm_options = format!("-Xms{}M -Xmx{}M", memory.initial_mb, memory.maximum_mb);
    command
        .env("JAVA_HOME", java_home)
        .env("AXOLI_JAVA_HOME", java_home)
        .env("PATH", prepend_java_bin(java_home))
        .env("AXOLI_JVM_OPTIONS", &jvm_options)
        .env("MCREATOR_JVM_OPTIONS", &jvm_options)
        .env("AXOLI_GAME_DIR", game_dir)
        .env("MCREATOR_GAME_DIR", game_dir)
        .env("AXOLI_TEST_USERNAME", username)
        .env("MCREATOR_TEST_USERNAME", username)
        .env("AXOLI_TEST_UUID", account_uuid)
        .env("MCREATOR_TEST_UUID", account_uuid)
        .env("AXOLI_ACCOUNT_MODE", account_mode)
        .env("ORG_GRADLE_PROJECT_username", username)
        .env("AXOLI_PROJECT_DIR", project_dir)
        .env("AXOLI_PROJECT_NAME", &project.name)
        .env("AXOLI_MOD_ID", &project.mod_id)
        .env("AXOLI_PACKAGE", &project.package_name)
        .env("AXOLI_LOADER", &project.loader)
        .env("AXOLI_MINECRAFT_VERSION", SUPPORTED_MINECRAFT_VERSION)
        .env("AXOLI_NEOFORGE_VERSION", SUPPORTED_NEOFORGE_VERSION)
        .env("TERM", "dumb");
}

fn prepend_java_bin(java_home: &Path) -> std::ffi::OsString {
    let java_bin = java_home.join("bin");
    let existing_path = env::var_os("PATH").unwrap_or_default();
    let mut paths = vec![java_bin];
    paths.extend(env::split_paths(&existing_path));
    env::join_paths(paths).unwrap_or(existing_path)
}

fn cleanup_gradle_environment(command: &mut Command) {
    for key in [
        "JAVA_HOME",
        "JRE_HOME",
        "JDK_HOME",
        "CLASSPATH",
        "_JAVA_OPTIONS",
        "JAVA_OPTS",
        "JAVA_TOOL_OPTIONS",
        "JAVACMD",
        "JDK_JAVA_OPTIONS",
        "GRADLE_HOME",
        "GRADLE_OPTS",
        "GRADLE_USER_HOME",
        "CI",
    ] {
        command.env_remove(key);
    }
}

fn find_java_home(explicit: Option<&str>) -> Result<JavaSelection, String> {
    let mut candidates = Vec::new();
    for path in bundled_java_homes() {
        candidates.push(("bundled Axoli JDK".to_string(), path));
    }
    for path in local_mcreator_jdks() {
        candidates.push(("local MCreator JDK".to_string(), path));
    }
    if let Some(path) = explicit.filter(|value| !value.trim().is_empty()) {
        candidates.push(("explicit javaHome".to_string(), PathBuf::from(path)));
    }
    for key in ["AXOLI_JAVA_HOME", "MCREATOR_JAVA_HOME", "JAVA_HOME"] {
        if let Some(path) = env::var_os(key) {
            candidates.push((format!("{key} environment variable"), PathBuf::from(path)));
        }
    }
    for path in java_from_path() {
        candidates.push(("PATH java executable".to_string(), path));
    }

    let mut accepted = Vec::new();
    let mut rejected = Vec::new();
    let mut seen = HashSet::new();
    for (label, candidate) in candidates {
        let Some(home) = normalize_java_home(candidate) else {
            rejected.push(format!("{label}: no complete JDK (bin/java and bin/javac)"));
            continue;
        };
        let key = display_path(&home).to_ascii_lowercase();
        if !seen.insert(key) {
            continue;
        }
        match java_major_version(&home) {
            Ok(major) if major >= REQUIRED_JAVA_MAJOR => {
                accepted.push(JavaCandidate { label, home, major })
            }
            Ok(major) => rejected.push(format!(
                "{label} at '{}': Java {major} rejected; Java {REQUIRED_JAVA_MAJOR}+ is required",
                home.display()
            )),
            Err(error) => rejected.push(format!("{label} at '{}': {error}", home.display())),
        }
    }

    if let Some(selected) = preferred_java_home(&accepted) {
        return Ok(selected);
    }
    let details = if rejected.is_empty() {
        "No Java candidates were found".to_string()
    } else {
        format!("Rejected candidates: {}", rejected.join("; "))
    };
    Err(format!(
        "A full Java {REQUIRED_JAVA_MAJOR} or newer JDK is required for Minecraft {SUPPORTED_MINECRAFT_VERSION} / NeoForge {SUPPORTED_NEOFORGE_VERSION}. {details}. Install a Java 21 JDK or pass its javaHome explicitly."
    ))
}

fn preferred_java_home(candidates: &[JavaCandidate]) -> Option<JavaSelection> {
    candidates
        .iter()
        .filter(|candidate| candidate.major >= REQUIRED_JAVA_MAJOR)
        .min_by_key(|candidate| {
            (
                candidate.major != REQUIRED_JAVA_MAJOR,
                candidate.major.saturating_sub(REQUIRED_JAVA_MAJOR),
            )
        })
        .map(|candidate| JavaSelection {
            label: candidate.label.clone(),
            home: candidate.home.clone(),
            major: candidate.major,
        })
}

fn java_major_version(java_home: &Path) -> Result<u32, String> {
    let executable = java_executable(java_home);
    let mut command = Command::new(&executable);
    command.arg("-version");
    hide_windows_console(&mut command);
    let output = command
        .output()
        .map_err(|error| format!("could not execute '{}': {error}", executable.display()))?;
    let version_output = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    if !output.status.success() {
        return Err(format!(
            "java -version failed with exit code {}",
            format_exit_code(output.status.code())
        ));
    }
    parse_java_major_version(&version_output)
        .ok_or_else(|| "java -version did not report a readable version".to_string())
}

fn parse_java_major_version(output: &str) -> Option<u32> {
    for line in output.lines() {
        let Some(version) = line.split('"').nth(1).or_else(|| {
            line.split_whitespace().find(|token| {
                token
                    .chars()
                    .next()
                    .is_some_and(|character| character.is_ascii_digit())
            })
        }) else {
            continue;
        };
        let mut components = version.split('.');
        let first = components.next()?.parse::<u32>().ok()?;
        return if first == 1 {
            components.next()?.parse::<u32>().ok()
        } else {
            Some(first)
        };
    }
    None
}

fn normalize_java_home(candidate: PathBuf) -> Option<PathBuf> {
    let candidate = strip_windows_verbatim_prefix(fs::canonicalize(candidate).ok()?);
    let file_name = candidate
        .file_name()?
        .to_string_lossy()
        .to_ascii_lowercase();
    let home = if file_name == "java.exe" || file_name == "java" || file_name == "javac.exe" {
        candidate.parent()?.parent()?.to_path_buf()
    } else if file_name == "bin" {
        candidate.parent()?.to_path_buf()
    } else {
        candidate
    };
    let java = java_executable(&home);
    let javac = if cfg!(target_os = "windows") {
        home.join("bin/javac.exe")
    } else {
        home.join("bin/javac")
    };
    (java.is_file() && javac.is_file()).then_some(home)
}

fn java_executable(java_home: &Path) -> PathBuf {
    if cfg!(target_os = "windows") {
        java_home.join("bin/java.exe")
    } else {
        java_home.join("bin/java")
    }
}

fn bundled_java_homes() -> Vec<PathBuf> {
    env::current_exe()
        .ok()
        .map(|executable| bundled_java_candidates(&executable))
        .unwrap_or_default()
}

fn bundled_java_candidates(executable: &Path) -> Vec<PathBuf> {
    let Some(directory) = executable.parent() else {
        return Vec::new();
    };
    let mut candidates = Vec::new();
    if directory.file_name().is_some_and(|name| name == "MacOS") {
        if let Some(contents) = directory.parent() {
            candidates.push(contents.join("Resources/jdk"));
        }
    }
    candidates.push(directory.join("jdk"));
    candidates
}

fn local_mcreator_jdks() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(profile) = env::var_os("USERPROFILE") {
        let root = PathBuf::from(profile).join("Desktop/MCreator");
        let mut installations = fs::read_dir(&root)
            .ok()
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
            .filter(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .to_ascii_lowercase()
                    .starts_with("mcreator ")
            })
            .map(|entry| entry.path())
            .collect::<Vec<_>>();
        installations.sort_by(|left, right| right.file_name().cmp(&left.file_name()));
        candidates.extend(installations.into_iter().map(|path| path.join("jdk")));
        candidates.push(PathBuf::from(env::var_os("USERPROFILE").unwrap()).join("MCreator/jdk"));
    }
    for variable in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
        if let Some(root) = env::var_os(variable) {
            let root = PathBuf::from(root);
            for name in [
                "Pylo/MCreator-2026.2/jdk",
                "Pylo/MCreator 2026.2/jdk",
                "Pylo/MCreator-2026.1/jdk",
                "Pylo/MCreator 2026.1/jdk",
                "MCreator 2026.2/jdk",
                "MCreator 2026.1/jdk",
            ] {
                candidates.push(root.join(name));
            }
        }
    }
    candidates
}

fn java_from_path() -> Vec<PathBuf> {
    let Some(path) = env::var_os("PATH") else {
        return Vec::new();
    };
    env::split_paths(&path)
        .filter_map(|directory| {
            let executable = if cfg!(target_os = "windows") {
                directory.join("java.exe")
            } else {
                directory.join("java")
            };
            executable.is_file().then_some(executable)
        })
        .collect()
}

fn acquire_run_lock(lock_path: &Path, status_path: &Path) -> Result<File, String> {
    if let Some(pid) = read_status(status_path).and_then(|status| status.pid) {
        if is_process_running(pid) {
            return Err(duplicate_run_error(pid, lock_path));
        }
    }

    match OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(lock_path)
    {
        Ok(mut file) => {
            file.write_all(b"starting\n")
                .and_then(|_| file.sync_all())
                .map_err(|error| format!("Cannot initialize run lock: {error}"))?;
            Ok(file)
        }
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            if let Some(pid) = read_lock_pid(lock_path)
                .or_else(|| read_status(status_path).and_then(|status| status.pid))
            {
                if is_process_running(pid) {
                    return Err(duplicate_run_error(pid, lock_path));
                }
            }
            fs::remove_file(lock_path).map_err(|remove_error| {
                format!(
                    "A stale run lock exists at '{}' and could not be removed: {remove_error}",
                    lock_path.display()
                )
            })?;
            OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(lock_path)
                .map_err(|retry_error| {
                    format!(
                        "Another run started while clearing stale lock '{}': {retry_error}",
                        lock_path.display()
                    )
                })
        }
        Err(error) => Err(format!(
            "Could not acquire run lock '{}': {error}",
            lock_path.display()
        )),
    }
}

fn duplicate_run_error(pid: u32, lock_path: &Path) -> String {
    format!(
        "A Minecraft test is already running for this workspace (PID {pid}). Follow '{}' for live output instead of starting a duplicate.",
        lock_path
            .parent()
            .unwrap_or(Path::new("."))
            .join("run.log")
            .display()
    )
}

fn read_lock_pid(lock_path: &Path) -> Option<u32> {
    fs::read_to_string(lock_path).ok()?.trim().parse().ok()
}

fn release_run_lock(lock_file: File, lock_path: &Path) {
    drop(lock_file);
    let _ = fs::remove_file(lock_path);
}

fn terminate_child(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

fn mark_run_stopped(status: &mut RunStatus) {
    status.status = "stopped".to_string();
    status.pid = None;
    status.exit_code = None;
    status.message = "Minecraft dev client stopped by user".to_string();
    status.readiness_source = None;
    status.updated_at = unix_timestamp();
}

fn wait_for_process_exit(pid: u32, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    while is_process_running(pid) && Instant::now() < deadline {
        thread::sleep(Duration::from_millis(50));
    }
    !is_process_running(pid)
}

#[cfg(target_os = "windows")]
fn terminate_process_tree(pid: u32) -> Result<(), String> {
    let mut command = Command::new("taskkill.exe");
    command
        .arg("/PID")
        .arg(pid.to_string())
        .arg("/T")
        .arg("/F")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    command.creation_flags(CREATE_NO_WINDOW);
    let status = command
        .status()
        .map_err(|error| format!("Could not start Windows process-tree shutdown: {error}"))?;
    if status.success() || !is_process_running(pid) {
        Ok(())
    } else {
        Err(format!(
            "Windows could not stop the Minecraft process tree for PID {pid}"
        ))
    }
}

#[cfg(unix)]
fn terminate_process_tree(pid: u32) -> Result<(), String> {
    let signal_group = |signal: &str| {
        Command::new("kill")
            .arg(signal)
            .arg("--")
            .arg(format!("-{pid}"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
    };
    let status = signal_group("-TERM")
        .map_err(|error| format!("Could not request Minecraft process-tree shutdown: {error}"))?;
    if status.success() || !is_process_running(pid) {
        Ok(())
    } else {
        Err(format!(
            "Could not stop the Minecraft process group for PID {pid}"
        ))
    }
}

#[cfg(not(any(target_os = "windows", unix)))]
fn terminate_process_tree(_pid: u32) -> Result<(), String> {
    Err("Stopping the Minecraft process tree is not supported on this platform".to_string())
}

fn read_status(status_path: &Path) -> Option<RunStatus> {
    serde_json::from_slice(&fs::read(status_path).ok()?).ok()
}

fn reconcile_stale_status(status_path: &Path, log_path: &Path, lock_path: &Path) {
    let Some(mut status) = read_status(status_path) else {
        return;
    };
    if !matches!(
        status.status.as_str(),
        "starting" | "running" | "client_ready"
    ) {
        return;
    }
    let Some(pid) = status.pid else {
        return;
    };
    if is_process_running(pid) {
        return;
    }
    let output = read_tail(log_path, LOG_TAIL_LIMIT).unwrap_or_default();
    let succeeded = output.contains("BUILD SUCCESSFUL") && !minecraft_crashed(&output);
    status.status = if succeeded { "completed" } else { "failed" }.to_string();
    status.message = if succeeded {
        "Gradle completed while Axoli was not monitoring the process".to_string()
    } else {
        decode_gradle_error(&output, false)
    };
    status.updated_at = unix_timestamp();
    let _ = write_run_status(status_path, &status);
    let _ = fs::remove_file(lock_path);
}

#[cfg(target_os = "windows")]
fn is_process_running(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, WaitForSingleObject};

    const SYNCHRONIZE_ACCESS: u32 = 0x0010_0000;
    const WAIT_TIMEOUT: u32 = 0x0000_0102;
    let handle = unsafe { OpenProcess(SYNCHRONIZE_ACCESS, 0, pid) };
    if handle.is_null() {
        return false;
    }
    let wait_result = unsafe { WaitForSingleObject(handle, 0) };
    unsafe {
        CloseHandle(handle);
    }
    wait_result == WAIT_TIMEOUT
}

#[cfg(not(target_os = "windows"))]
fn is_process_running(pid: u32) -> bool {
    PathBuf::from(format!("/proc/{pid}")).exists()
}

fn initialize_log(log_path: &Path) -> Result<(), String> {
    File::create(log_path)
        .and_then(|file| file.sync_all())
        .map_err(|error| {
            format!(
                "Cannot initialize run log '{}': {error}",
                log_path.display()
            )
        })
}

fn append_log(log_path: &Path, label: &str, line: &str) {
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_path) {
        let sanitized = line.replace(['\r', '\n'], " ");
        let _ = writeln!(file, "[{label}] {sanitized}");
        let _ = file.flush();
    }
}

fn read_tail(path: &Path, limit: u64) -> Result<String, String> {
    let mut file =
        File::open(path).map_err(|error| format!("Cannot read '{}': {error}", path.display()))?;
    let length = file
        .metadata()
        .map_err(|error| format!("Cannot inspect '{}': {error}", path.display()))?
        .len();
    if length > limit {
        file.seek(std::io::SeekFrom::Start(length - limit))
            .map_err(|error| format!("Cannot seek '{}': {error}", path.display()))?;
    }
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes)
        .map_err(|error| format!("Cannot read '{}': {error}", path.display()))?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

fn decode_gradle_error(output: &str, process_succeeded: bool) -> String {
    let output = output.replace('\u{00a0}', " ");
    if output.contains("Invalid bare key: '${mod_id}'")
        || output.contains("not a valid mod file") && output.contains("${mod_id}")
    {
        return "NeoForge rejected an unresolved generated mod manifest; run again so Axoli can repair neoforge.mods.toml".to_string();
    }
    if minecraft_crashed(&output) {
        return "Minecraft opened but NeoForge stopped during mod loading; inspect the final crash details in .axoli/run.log and run/crash-reports".to_string();
    }
    if output.contains("The system cannot find the path specified") {
        return "Windows could not resolve the selected Java or Gradle wrapper path; verify javaHome and regenerate the wrapper".to_string();
    }
    if output.contains("UnsupportedClassVersionError")
        || output.contains("requires Java 21")
        || output.contains("Java 21 or newer")
    {
        return "The build started with an incompatible Java runtime; select a full Java 21 JDK"
            .to_string();
    }
    if output.contains("Invalid maximum heap size:") {
        return "Java rejected the configured Xmx value; lower Minecraft memory in Run settings"
            .to_string();
    }
    if output.contains("Invalid initial heap size:")
        || output.contains("Initial heap size set to a larger value than the maximum heap size")
    {
        return "Java rejected the configured Xms value; lower Minecraft memory in Run settings"
            .to_string();
    }
    if output.contains("java.lang.OutOfMemoryError: Java heap space")
        || output.contains("Could not reserve enough space for")
        || output.contains("GC overhead limit exceeded")
        || output.contains("Daemon stopping because JVM tenured space is exhausted")
    {
        return "Java/Gradle ran out of memory; close other applications or adjust Run memory"
            .to_string();
    }
    if output.contains("Could not resolve ")
        || output.contains("Could not GET ")
        || output.contains("Could not HEAD ")
        || output.contains("Network is unreachable")
        || output.contains("UnknownHostException")
    {
        return "Gradle could not download a dependency; check internet, firewall, and proxy settings, then run again".to_string();
    }
    if output.contains("java.util.zip.ZipException: error in opening zip file")
        || output.contains("Could not resolve all files for configuration")
    {
        return "Gradle dependency cache appears incomplete or corrupt; clear the affected Gradle cache and retry".to_string();
    }
    if output.contains("Could not compile build file") || output.contains("Compilation failed") {
        return "Generated Gradle or Java code did not compile; inspect the final errors in .axoli/run.log".to_string();
    }
    if output.contains("Execution failed for task ':runClient'")
        || output.contains("Task :runClient FAILED")
    {
        return "The Minecraft dev client crashed; inspect .axoli/run.log and the run/crash-reports folder".to_string();
    }
    if output.contains("BUILD FAILED") || !process_succeeded {
        return "Gradle reported a build or run failure; inspect the final errors in .axoli/run.log".to_string();
    }
    "Minecraft dev client process exited successfully".to_string()
}

#[allow(clippy::too_many_arguments)]
fn new_run_status(
    status: &str,
    message: &str,
    pid: Option<u32>,
    command: &str,
    project_dir: &Path,
    java: Option<&JavaSelection>,
    username: &str,
    memory: MemoryConfig,
) -> RunStatus {
    RunStatus {
        status: status.to_string(),
        pid,
        exit_code: None,
        message: message.to_string(),
        command: command.to_string(),
        project_dir: display_path(project_dir),
        java_home: java
            .map(|java| display_path(&java.home))
            .unwrap_or_default(),
        java_major: java.map(|java| java.major),
        minecraft_version: SUPPORTED_MINECRAFT_VERSION.to_string(),
        neo_forge_version: SUPPORTED_NEOFORGE_VERSION.to_string(),
        username: username.to_string(),
        xms: format!("{}M", memory.initial_mb),
        xmx: format!("{}M", memory.maximum_mb),
        readiness_source: None,
        updated_at: unix_timestamp(),
    }
}

fn write_run_status(path: &Path, status: &RunStatus) -> Result<(), String> {
    write_json_atomic(path, status)
}

fn format_exit_code(code: Option<i32>) -> String {
    code.map(|code| code.to_string())
        .unwrap_or_else(|| "unavailable".to_string())
}

#[cfg(target_os = "windows")]
fn minecraft_window_handles() -> HashSet<isize> {
    visible_windows()
        .into_iter()
        .filter(|(_, title)| title.to_ascii_lowercase().contains("minecraft"))
        .map(|(handle, _)| handle)
        .collect()
}

#[cfg(not(target_os = "windows"))]
fn minecraft_window_handles() -> HashSet<isize> {
    HashSet::new()
}

#[cfg(target_os = "windows")]
fn new_minecraft_window(baseline: &HashSet<isize>) -> Option<String> {
    visible_windows().into_iter().find_map(|(handle, title)| {
        (is_ready_minecraft_window_title(&title) && !baseline.contains(&handle)).then_some(title)
    })
}

#[cfg(not(target_os = "windows"))]
fn new_minecraft_window(_baseline: &HashSet<isize>) -> Option<String> {
    None
}

fn is_ready_minecraft_window_title(title: &str) -> bool {
    let title = title.to_ascii_lowercase();
    title.contains("minecraft")
        && !title.contains("loading")
        && !title.contains("crash")
        && !title.contains("not responding")
}

#[cfg(target_os = "windows")]
fn visible_windows() -> Vec<(isize, String)> {
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowTextW, IsWindowVisible,
    };

    unsafe extern "system" fn collect_window(hwnd: HWND, lparam: LPARAM) -> i32 {
        if unsafe { IsWindowVisible(hwnd) } == 0 {
            return 1;
        }
        let length = unsafe { GetWindowTextLengthW(hwnd) };
        if length <= 0 {
            return 1;
        }
        let mut title = vec![0u16; length as usize + 1];
        let copied = unsafe { GetWindowTextW(hwnd, title.as_mut_ptr(), title.len() as i32) };
        if copied > 0 {
            let windows = unsafe { &mut *(lparam as *mut Vec<(isize, String)>) };
            windows.push((
                hwnd as isize,
                String::from_utf16_lossy(&title[..copied as usize]),
            ));
        }
        1
    }

    let mut windows = Vec::new();
    unsafe {
        EnumWindows(
            Some(collect_window),
            (&mut windows as *mut Vec<(isize, String)>) as isize,
        );
    }
    windows
}

#[cfg(target_os = "windows")]
fn hide_windows_console(command: &mut Command) {
    command.creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);
}

#[cfg(not(target_os = "windows"))]
fn hide_windows_console(command: &mut Command) {
    #[cfg(unix)]
    command.process_group(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn memory_config_has_safe_bounds() {
        assert_eq!(memory_config(0).initial_mb, MIN_MEMORY_MB);
        assert_eq!(memory_config(0).maximum_mb, MIN_MEMORY_MB);
        assert_eq!(memory_config(8192).initial_mb, 4096);
        assert_eq!(memory_config(8192).maximum_mb, 8192);
        assert_eq!(memory_config(u32::MAX).maximum_mb, MAX_MEMORY_MB);
    }

    #[test]
    fn run_command_is_always_the_wrapper_run_client_task() {
        assert!(normalized_run_command("").contains("runClient"));
        assert_eq!(
            normalized_run_command("powershell -Command Remove-Item *"),
            normalized_run_command("gradle runClient")
        );
    }

    #[test]
    fn account_values_are_stable_and_safe() {
        assert_eq!(configured_username(Some("Dev Player!")), "DevPlayer");
        assert_eq!(
            configured_account_uuid(Some("not-a-uuid")),
            DEFAULT_ACCOUNT_UUID
        );
        assert_eq!(configured_account_mode(Some("online")), "offline-dev");
    }

    #[test]
    fn java_version_parser_rejects_corretto_8_and_accepts_java_21() {
        assert_eq!(
            parse_java_major_version(
                "openjdk version \"1.8.0_482\"\nOpenJDK Runtime Environment Corretto"
            ),
            Some(8)
        );
        assert_eq!(
            parse_java_major_version("openjdk version \"21.0.10\" 2026-01-20"),
            Some(21)
        );
        assert_eq!(
            parse_java_major_version("openjdk version \"25.0.2\" 2026-01-20"),
            Some(25)
        );
    }

    #[test]
    fn exact_java_21_beats_java_25_and_java_8_is_never_selected() {
        let candidates = vec![
            JavaCandidate {
                label: "JAVA_HOME Amazon Corretto".to_string(),
                home: PathBuf::from(r"C:\Program Files\Amazon Corretto\jdk1.8.0_482"),
                major: 8,
            },
            JavaCandidate {
                label: "MCreator 2026.2".to_string(),
                home: PathBuf::from(r"C:\Users\colin\Desktop\MCreator\MCreator 2026.2\jdk"),
                major: 25,
            },
            JavaCandidate {
                label: "MCreator 2026.1".to_string(),
                home: PathBuf::from(r"C:\Users\colin\Desktop\MCreator\MCreator 2026.1\jdk"),
                major: 21,
            },
        ];
        let selected = preferred_java_home(&candidates).expect("Java 21 selection");
        assert_eq!(selected.major, 21);
        assert_eq!(
            selected.home,
            PathBuf::from(r"C:\Users\colin\Desktop\MCreator\MCreator 2026.1\jdk")
        );
    }

    #[test]
    fn portable_export_finds_the_jdk_beside_the_executable() {
        assert_eq!(
            bundled_java_candidates(Path::new(r"C:\Axoli Creator\Axoli Creator.exe")),
            vec![PathBuf::from(r"C:\Axoli Creator\jdk")]
        );
    }

    #[test]
    fn macos_bundle_finds_the_jdk_in_app_resources() {
        assert_eq!(
            bundled_java_candidates(Path::new(
                "/Applications/Axoli Creator.app/Contents/MacOS/Axoli Creator"
            )),
            vec![
                PathBuf::from("/Applications/Axoli Creator.app/Contents/Resources/jdk"),
                PathBuf::from("/Applications/Axoli Creator.app/Contents/MacOS/jdk"),
            ]
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn installed_mcreator_2026_1_jdk_is_java_21_when_present() {
        let java_21 = PathBuf::from(r"C:\Users\colin\Desktop\MCreator\MCreator 2026.1\jdk");
        let java_8 = PathBuf::from(r"C:\Program Files\Amazon Corretto\jdk1.8.0_482");
        if java_21.is_dir() {
            assert_eq!(java_major_version(&java_21).expect("probe Java 21"), 21);
        }
        if java_8.is_dir() {
            assert_eq!(java_major_version(&java_8).expect("probe Java 8"), 8);
        }
    }

    #[test]
    fn readiness_requires_neoforge_and_client_markers() {
        assert!(readiness_from_logs(
            "Setting user: Dev\nNeoForge mod loading, version 21.1.232"
        ));
        assert!(readiness_from_logs(
            "ModLauncher running: args [...]\n[Render thread] Sound engine started"
        ));
        assert!(!readiness_from_logs("NeoForge mod loading"));
        assert!(!readiness_from_logs("Sound engine started"));
    }

    #[test]
    fn minecraft_crashes_override_a_successful_gradle_exit() {
        let output = "BUILD SUCCESSFUL\nMod loading failures have occurred\nCrash report saved to .\\crash-reports\\crash.txt";
        assert!(minecraft_crashed(output));
        assert!(decode_gradle_error(output, true).contains("stopped during mod loading"));
    }

    #[test]
    fn neoforge_loading_window_is_not_reported_as_ready() {
        assert!(!is_ready_minecraft_window_title(
            "Minecraft: NeoForge Loading..."
        ));
        assert!(is_ready_minecraft_window_title(
            "Minecraft* 1.21.1 - Singleplayer"
        ));
    }

    #[test]
    fn diagnostics_explain_the_observed_windows_path_failure() {
        let message = decode_gradle_error("The system cannot find the path specified.", false);
        assert!(message.contains("Java or Gradle wrapper path"));
        assert!(decode_gradle_error("BUILD FAILED", false).contains(".axoli/run.log"));
    }

    #[test]
    fn active_status_prevents_duplicate_run_even_without_lock_file() {
        let root = env::temp_dir().join(format!(
            "axoli-run-lock-test-{}-{}",
            std::process::id(),
            Instant::now().elapsed().as_nanos()
        ));
        fs::create_dir_all(&root).expect("test directory");
        let status_path = root.join("run-status.json");
        let lock_path = root.join("run.lock");
        let status = RunStatus {
            status: "running".to_string(),
            pid: Some(std::process::id()),
            exit_code: None,
            message: "running".to_string(),
            command: normalized_run_command(""),
            project_dir: display_path(&root),
            java_home: String::new(),
            java_major: Some(21),
            minecraft_version: SUPPORTED_MINECRAFT_VERSION.to_string(),
            neo_forge_version: SUPPORTED_NEOFORGE_VERSION.to_string(),
            username: DEFAULT_USERNAME.to_string(),
            xms: "512M".to_string(),
            xmx: "1024M".to_string(),
            readiness_source: None,
            updated_at: unix_timestamp(),
        };
        write_run_status(&status_path, &status).expect("status file");
        assert!(acquire_run_lock(&lock_path, &status_path)
            .expect_err("duplicate run rejected")
            .contains("already running"));
        fs::remove_dir_all(root).expect("remove test directory");
    }

    #[test]
    fn deliberate_stop_clears_active_process_state() {
        let mut status = RunStatus {
            status: "client_ready".to_string(),
            pid: Some(42),
            exit_code: Some(1),
            message: "Minecraft dev client is ready".to_string(),
            command: normalized_run_command(""),
            project_dir: "C:\\workspace".to_string(),
            java_home: "C:\\jdk".to_string(),
            java_major: Some(21),
            minecraft_version: SUPPORTED_MINECRAFT_VERSION.to_string(),
            neo_forge_version: SUPPORTED_NEOFORGE_VERSION.to_string(),
            username: DEFAULT_USERNAME.to_string(),
            xms: "512M".to_string(),
            xmx: "1024M".to_string(),
            readiness_source: Some("minecraft-window+process".to_string()),
            updated_at: "old".to_string(),
        };

        mark_run_stopped(&mut status);

        assert_eq!(status.status, "stopped");
        assert_eq!(status.pid, None);
        assert_eq!(status.exit_code, None);
        assert_eq!(status.readiness_source, None);
        assert_eq!(status.message, "Minecraft dev client stopped by user");
        assert_ne!(status.updated_at, "old");
    }
}
