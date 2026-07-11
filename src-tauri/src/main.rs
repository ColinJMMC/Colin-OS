#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::env;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const DEFAULT_USERNAME: &str = "Dev";
const MIN_MEMORY_MB: u32 = 512;
const LOG_TAIL_LIMIT: usize = 64 * 1024;

#[derive(Debug, Deserialize)]
struct ProjectFile {
    path: String,
    bytes: Vec<u8>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunProject {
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
struct RunLaunchResult {
    status: String,
    pid: u32,
    command: String,
    project_dir: String,
    java_home: String,
    username: String,
    account_uuid: String,
    memory_xms: String,
    memory_xmx: String,
    log_file: String,
    status_file: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RunStateSnapshot {
    status_json: String,
    log: String,
}

#[derive(Debug, Clone, Copy)]
struct MemoryConfig {
    initial_mb: u32,
    maximum_mb: u32,
}

#[tauri::command]
fn run_minecraft_client(project: RunProject) -> Result<RunLaunchResult, String> {
    let project_dir = resolve_project_dir(&project.project_dir)?;
    fs::create_dir_all(&project_dir).map_err(|error| {
        format!(
            "Cannot create NeoForge project directory '{}': {error}",
            project_dir.display()
        )
    })?;

    let game_dir = safe_relative_path(&project.game_dir)
        .map_err(|error| format!("Invalid test game directory: {error}"))?;
    let game_dir_path = project_dir.join(game_dir);
    fs::create_dir_all(&game_dir_path).map_err(|error| {
        format!(
            "Cannot create Minecraft test directory '{}': {error}",
            game_dir_path.display()
        )
    })?;

    write_workspace_files(&project_dir, &project.files)?;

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
    let lock_file = acquire_run_lock(&lock_path, &status_path)?;
    let log_file = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .open(&log_path)
        .map_err(|error| format!("Cannot open run log '{}': {error}", log_path.display()))?;
    let log = Arc::new(Mutex::new(log_file));
    let output_tail = Arc::new(Mutex::new(String::new()));
    let memory = memory_config(project.memory_mb);
    let username = configured_username(
        project
            .account_name
            .as_deref()
            .or(project.username.as_deref()),
    );
    let account_uuid = configured_account_uuid(project.account_uuid.as_deref());
    let account_mode = configured_account_mode(project.account_mode.as_deref());
    let java_home = match find_java_home(project.java_home.as_deref()) {
        Ok(java_home) => java_home,
        Err(error) => {
            append_log_line(&log, &output_tail, "axoli-error", &error);
            write_run_status(
                &status_path,
                "failed",
                None,
                None,
                &error,
                &normalized_run_command(&project.command),
                &project_dir,
                Path::new(""),
                &username,
                memory,
            );
            drop(lock_file);
            let _ = fs::remove_file(&lock_path);
            return Err(error);
        }
    };
    let command_text = normalized_run_command(&project.command);

    append_log_line(
        &log,
        &output_tail,
        "axoli",
        &format!("Preparing {} client for {}", project.loader, project.name),
    );
    append_log_line(
        &log,
        &output_tail,
        "axoli",
        &format!("Workspace: {}", project_dir.display()),
    );
    append_log_line(
        &log,
        &output_tail,
        "axoli",
        &format!("Command: {command_text}"),
    );
    append_log_line(
        &log,
        &output_tail,
        "axoli",
        &format!("Java: {}", java_home.display()),
    );
    append_log_line(
        &log,
        &output_tail,
        "axoli",
        &format!("Dev account: {username} ({account_uuid}, {account_mode})"),
    );
    append_log_line(
        &log,
        &output_tail,
        "axoli",
        &format!(
            "JVM memory: -Xms{}M -Xmx{}M",
            memory.initial_mb, memory.maximum_mb
        ),
    );

    write_run_status(
        &status_path,
        "starting",
        None,
        None,
        "Preparing the Gradle process",
        &command_text,
        &project_dir,
        &java_home,
        &username,
        memory,
    );

    let mut command = match build_command(&project_dir, &command_text) {
        Ok(command) => command,
        Err(error) => {
            append_log_line(&log, &output_tail, "axoli-error", &error);
            write_run_status(
                &status_path,
                "failed",
                None,
                None,
                &error,
                &command_text,
                &project_dir,
                &java_home,
                &username,
                memory,
            );
            drop(lock_file);
            let _ = fs::remove_file(&lock_path);
            return Err(error);
        }
    };
    cleanup_gradle_environment(&mut command);
    configure_command_environment(
        &mut command,
        &project,
        &project_dir,
        &game_dir_path,
        &java_home,
        &username,
        &account_uuid,
        &account_mode,
        memory,
    );
    command
        .current_dir(&project_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_windows_console(&mut command);

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            let message = format!(
                "Could not start Gradle process in '{}': {error}",
                project_dir.display()
            );
            append_log_line(&log, &output_tail, "axoli-error", &message);
            write_run_status(
                &status_path,
                "failed",
                None,
                None,
                &message,
                &command_text,
                &project_dir,
                &java_home,
                &username,
                memory,
            );
            drop(lock_file);
            let _ = fs::remove_file(&lock_path);
            return Err(message);
        }
    };

    let pid = child.id();
    write_run_status(
        &status_path,
        "running",
        Some(pid),
        None,
        "Gradle process started",
        &command_text,
        &project_dir,
        &java_home,
        &username,
        memory,
    );
    append_log_line(
        &log,
        &output_tail,
        "axoli",
        &format!("Gradle process started with PID {pid}"),
    );

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Gradle stdout pipe was not available".to_string())?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Gradle stderr pipe was not available".to_string())?;
    let stdout_log = Arc::clone(&log);
    let stdout_tail = Arc::clone(&output_tail);
    let stdout_thread =
        thread::spawn(move || pump_output(stdout, stdout_log, stdout_tail, "stdout"));
    let stderr_log = Arc::clone(&log);
    let stderr_tail = Arc::clone(&output_tail);
    let stderr_thread =
        thread::spawn(move || pump_output(stderr, stderr_log, stderr_tail, "stderr"));

    let ready_log = Arc::clone(&log);
    let ready_tail = Arc::clone(&output_tail);
    let ready_status = status_path.clone();
    let ready_project_dir = project_dir.clone();
    let ready_java_home = java_home.clone();
    let ready_username = username.clone();
    let ready_command = command_text.clone();
    thread::spawn(move || {
        for _ in 0..1200 {
            thread::sleep(Duration::from_millis(500));
            let output = ready_tail
                .lock()
                .map(|tail| tail.clone())
                .unwrap_or_default();
            let user_loaded = output.contains("Setting user:");
            let neoforge_loaded =
                output.contains("NeoForge mod loading") || output.contains("Mod List:");
            if user_loaded && neoforge_loaded {
                append_log_line(
                    &ready_log,
                    &ready_tail,
                    "axoli",
                    "Minecraft dev client reached ready log markers",
                );
                write_run_status(
                    &ready_status,
                    "client_ready",
                    Some(pid),
                    None,
                    "Minecraft dev client loaded the dev account and NeoForge",
                    &ready_command,
                    &ready_project_dir,
                    &ready_java_home,
                    &ready_username,
                    memory,
                );
                break;
            }
            if !is_process_running(pid) {
                break;
            }
        }
    });

    let monitor_log = Arc::clone(&log);
    let monitor_tail = Arc::clone(&output_tail);
    let monitor_status = status_path.clone();
    let monitor_project_dir = project_dir.clone();
    let monitor_java_home = java_home.clone();
    let monitor_username = username.clone();
    let monitor_command = command_text.clone();
    thread::spawn(move || {
        let exit_status = child.wait();
        let _ = stdout_thread.join();
        let _ = stderr_thread.join();
        let (status, diagnostic, exit_code) = match exit_status {
            Ok(exit_status) => {
                let output = monitor_tail
                    .lock()
                    .map(|tail| tail.clone())
                    .unwrap_or_default();
                let decoded = decode_gradle_error(&output, exit_status.success());
                (decoded.0, decoded.1.to_string(), exit_status.code())
            }
            Err(error) => (
                "failed",
                format!("Could not wait for Gradle process: {error}"),
                None,
            ),
        };
        append_log_line(
            &monitor_log,
            &monitor_tail,
            "axoli",
            &format!("Run finished: {status} - {diagnostic}"),
        );
        write_run_status(
            &monitor_status,
            status,
            Some(pid),
            exit_code,
            &diagnostic,
            &monitor_command,
            &monitor_project_dir,
            &monitor_java_home,
            &monitor_username,
            memory,
        );
        drop(lock_file);
        let _ = fs::remove_file(lock_path);
    });

    Ok(RunLaunchResult {
        status: "running".to_string(),
        pid,
        command: command_text,
        project_dir: project_dir.display().to_string(),
        java_home: java_home.display().to_string(),
        username,
        account_uuid,
        memory_xms: format!("-Xms{}M", memory.initial_mb),
        memory_xmx: format!("-Xmx{}M", memory.maximum_mb),
        log_file: log_path.display().to_string(),
        status_file: status_path.display().to_string(),
    })
}

#[tauri::command]
fn read_run_state(project_dir: String) -> Result<RunStateSnapshot, String> {
    let project_dir = resolve_project_dir(&project_dir)?;
    let axoli_dir = project_dir.join(".axoli");
    Ok(RunStateSnapshot {
        status_json: fs::read_to_string(axoli_dir.join("run-status.json")).unwrap_or_default(),
        log: fs::read_to_string(axoli_dir.join("run.log")).unwrap_or_default(),
    })
}

fn write_workspace_files(project_dir: &Path, files: &[ProjectFile]) -> Result<(), String> {
    for file in files {
        let relative = safe_relative_path(&file.path)?;
        let destination = project_dir.join(&relative);
        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent).map_err(|error| {
                format!(
                    "Cannot create generated directory '{}': {error}",
                    parent.display()
                )
            })?;
        }
        fs::write(&destination, &file.bytes).map_err(|error| {
            format!(
                "Cannot write generated file '{}': {error}",
                destination.display()
            )
        })?;

        #[cfg(unix)]
        if destination
            .file_name()
            .is_some_and(|name| name == "gradlew")
        {
            use std::os::unix::fs::PermissionsExt;
            let mut permissions = fs::metadata(&destination)
                .map_err(|error| format!("Cannot inspect '{}': {error}", destination.display()))?
                .permissions();
            permissions.set_mode(0o755);
            fs::set_permissions(&destination, permissions).map_err(|error| {
                format!(
                    "Cannot make '{}' executable: {error}",
                    destination.display()
                )
            })?;
        }
    }
    Ok(())
}

fn resolve_project_dir(raw_path: &str) -> Result<PathBuf, String> {
    let supplied = PathBuf::from(raw_path.trim());
    if supplied.as_os_str().is_empty() {
        return Err("The generated project directory is empty".to_string());
    }
    let path = if supplied.is_absolute() {
        supplied
    } else {
        let base = env::current_dir()
            .or_else(|_| {
                env::current_exe().map(|path| path.parent().unwrap_or(Path::new(".")).to_path_buf())
            })
            .map_err(|error| format!("Cannot resolve the Axoli application directory: {error}"))?;
        base.join(supplied)
    };
    Ok(path)
}

fn safe_relative_path(path: &str) -> Result<PathBuf, String> {
    let mut relative = PathBuf::new();
    for component in PathBuf::from(path).components() {
        match component {
            Component::Normal(part) => relative.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("Unsafe generated path: {path}"));
            }
        }
    }
    if relative.as_os_str().is_empty() {
        return Err(format!("Empty generated path: {path}"));
    }
    Ok(relative)
}

fn normalized_run_command(command: &str) -> String {
    let trimmed = command.trim();
    if trimmed.is_empty() || is_gradle_run_client_command(trimmed) {
        if cfg!(target_os = "windows") {
            "gradlew.bat runClient".to_string()
        } else {
            "./gradlew runClient".to_string()
        }
    } else {
        trimmed.to_string()
    }
}

fn is_gradle_run_client_command(command: &str) -> bool {
    let tokens = shell_words(command).unwrap_or_default();
    tokens.len() == 2
        && matches!(
            tokens[0].to_ascii_lowercase().as_str(),
            "gradle" | "gradlew" | "gradlew.bat" | "./gradlew" | ".\\gradlew" | ".\\gradlew.bat"
        )
        && tokens[1].eq_ignore_ascii_case("runclient")
}

fn build_command(project_dir: &Path, command_text: &str) -> Result<Command, String> {
    let tokens = shell_words(command_text)?;
    let program = tokens
        .first()
        .ok_or_else(|| "The run command is empty".to_string())?;
    let lower_program = program.to_ascii_lowercase();
    let wants_wrapper = matches!(
        lower_program.as_str(),
        "gradle" | "gradlew" | "gradlew.bat" | "./gradlew" | ".\\gradlew" | ".\\gradlew.bat"
    );

    if wants_wrapper {
        let wrapper_name = if cfg!(target_os = "windows") {
            "gradlew.bat"
        } else {
            "gradlew"
        };
        let wrapper = project_dir.join(wrapper_name);
        if !wrapper.is_file() {
            return Err(format!(
                "Gradle wrapper is missing. Expected '{}' after workspace generation",
                wrapper.display()
            ));
        }
        let mut command = if cfg!(target_os = "windows") {
            let mut command = Command::new("cmd.exe");
            command.args(["/D", "/C", "gradlew.bat"]);
            command
        } else {
            Command::new("./gradlew")
        };
        command.args(tokens.iter().skip(1));
        return Ok(command);
    }

    let is_batch = cfg!(target_os = "windows")
        && (lower_program.ends_with(".bat") || lower_program.ends_with(".cmd"));
    let mut command = if is_batch {
        let mut command = Command::new("cmd.exe");
        command.args(["/D", "/C"]);
        command
    } else {
        Command::new(program)
    };
    if is_batch {
        command.arg(program);
    }
    command.args(tokens.iter().skip(1));
    Ok(command)
}

fn shell_words(input: &str) -> Result<Vec<String>, String> {
    let mut words = Vec::new();
    let mut current = String::new();
    let mut quote = None;
    let mut has_content = false;

    for character in input.chars() {
        match (quote, character) {
            (Some(active), value) if value == active => quote = None,
            (None, '"') | (None, '\'') => quote = Some(character),
            (None, value) if value.is_whitespace() => {
                if has_content {
                    words.push(std::mem::take(&mut current));
                    has_content = false;
                }
            }
            (_, value) => {
                current.push(value);
                has_content = true;
            }
        }
    }

    if quote.is_some() {
        return Err("The run command contains an unterminated quote".to_string());
    }
    if has_content {
        words.push(current);
    }
    Ok(words)
}

fn memory_config(memory_mb: u32) -> MemoryConfig {
    let maximum_mb = memory_mb.max(MIN_MEMORY_MB);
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

fn configured_account_uuid(value: Option<&str>) -> String {
    let fallback = "8667ba71-b85a-4004-afb4-3e7c7b8c3d16";
    let uuid = value.unwrap_or(fallback).trim();
    if uuid.len() == 36
        && uuid.chars().enumerate().all(|(index, character)| {
            if matches!(index, 8 | 13 | 18 | 23) {
                character == '-'
            } else {
                character.is_ascii_hexdigit()
            }
        })
    {
        uuid.to_ascii_lowercase()
    } else {
        fallback.to_string()
    }
}

fn configured_account_mode(value: Option<&str>) -> String {
    if value.is_some_and(|mode| mode.eq_ignore_ascii_case("online")) {
        "online".to_string()
    } else {
        "offline-dev".to_string()
    }
}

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
        .env("AXOLI_MINECRAFT_VERSION", &project.minecraft_version)
        .env("AXOLI_NEOFORGE_VERSION", &project.neo_forge_version);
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
        "CI",
    ] {
        command.env_remove(key);
    }
}

fn find_java_home(explicit: Option<&str>) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Some(path) = explicit.filter(|value| !value.trim().is_empty()) {
        candidates.push(PathBuf::from(path));
    }
    for key in ["AXOLI_JAVA_HOME", "MCREATOR_JAVA_HOME", "JAVA_HOME"] {
        if let Some(path) = env::var_os(key) {
            candidates.push(PathBuf::from(path));
        }
    }
    candidates.extend(local_mcreator_jdks());
    if let Some(path) = java_from_path() {
        candidates.push(path);
    }

    for candidate in candidates {
        if let Some(home) = normalize_java_home(candidate) {
            return Ok(home);
        }
    }

    Err("Java was not found. Set JAVA_HOME or install/use the bundled MCreator JDK (Java 21 for the current NeoForge templates).".to_string())
}

fn normalize_java_home(candidate: PathBuf) -> Option<PathBuf> {
    let candidate = fs::canonicalize(candidate).ok()?;
    let mut possible_home = candidate.clone();
    let file_name = candidate
        .file_name()?
        .to_string_lossy()
        .to_ascii_lowercase();
    if file_name == "java.exe" || file_name == "java" {
        possible_home = candidate.parent()?.parent()?.to_path_buf();
    } else if file_name == "bin" {
        possible_home = candidate.parent()?.to_path_buf();
    }
    let executable = if cfg!(target_os = "windows") {
        possible_home.join("bin").join("java.exe")
    } else {
        possible_home.join("bin").join("java")
    };
    executable.is_file().then_some(possible_home)
}

fn local_mcreator_jdks() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(profile) = env::var_os("USERPROFILE") {
        let profile = PathBuf::from(profile);
        candidates.push(
            profile
                .join("Desktop")
                .join("MCreator")
                .join("MCreator 2026.2")
                .join("jdk"),
        );
        candidates.push(
            profile
                .join("Desktop")
                .join("MCreator")
                .join("MCreator 2026.1")
                .join("jdk"),
        );
        candidates.push(profile.join("MCreator").join("jdk"));
    }
    for variable in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
        if let Some(root) = env::var_os(variable) {
            let root = PathBuf::from(root);
            candidates.push(root.join("Pylo").join("MCreator-2026.2").join("jdk"));
            candidates.push(root.join("Pylo").join("MCreator 2026.2").join("jdk"));
            candidates.push(root.join("MCreator 2026.2").join("jdk"));
        }
    }
    candidates
}

fn java_from_path() -> Option<PathBuf> {
    let path = env::var_os("PATH")?;
    for directory in env::split_paths(&path) {
        let executable = if cfg!(target_os = "windows") {
            directory.join("java.exe")
        } else {
            directory.join("java")
        };
        if executable.is_file() {
            return Some(executable);
        }
    }
    None
}

fn acquire_run_lock(lock_path: &Path, status_path: &Path) -> Result<File, String> {
    match OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(lock_path)
    {
        Ok(mut file) => {
            let _ = file.write_all(b"starting\n");
            Ok(file)
        }
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            if let Some(pid) = read_status_pid(status_path) {
                if is_process_running(pid) {
                    return Err(format!(
                        "A Minecraft test process is already running (PID {pid}). See '{}' for live output.",
                        status_path.parent().unwrap_or(Path::new(".")).join("run.log").display()
                    ));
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
                        "Could not acquire run lock '{}': {retry_error}",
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

fn read_status_pid(status_path: &Path) -> Option<u32> {
    let text = fs::read_to_string(status_path).ok()?;
    let marker = "\"pid\": ";
    let start = text.find(marker)? + marker.len();
    let digits: String = text[start..]
        .chars()
        .take_while(|character| character.is_ascii_digit())
        .collect();
    digits.parse().ok()
}

fn is_process_running(pid: u32) -> bool {
    #[cfg(target_os = "windows")]
    {
        let mut command = Command::new("tasklist.exe");
        command.args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"]);
        hide_windows_console(&mut command);
        return command
            .output()
            .map(|output| {
                output.status.success()
                    && String::from_utf8_lossy(&output.stdout).contains(&format!("\"{pid}\""))
            })
            .unwrap_or(false);
    }
    #[cfg(not(target_os = "windows"))]
    {
        PathBuf::from(format!("/proc/{pid}")).exists()
    }
}

fn pump_output<R: std::io::Read>(
    stream: R,
    log: Arc<Mutex<File>>,
    tail: Arc<Mutex<String>>,
    label: &'static str,
) {
    for line in BufReader::new(stream).lines() {
        match line {
            Ok(line) => append_log_line(&log, &tail, label, &line),
            Err(error) => append_log_line(
                &log,
                &tail,
                "axoli-error",
                &format!("Could not read {label}: {error}"),
            ),
        }
    }
}

fn append_log_line(log: &Arc<Mutex<File>>, tail: &Arc<Mutex<String>>, label: &str, line: &str) {
    let entry = format!("[{label}] {line}\n");
    if let Ok(mut file) = log.lock() {
        let _ = file.write_all(entry.as_bytes());
        let _ = file.flush();
    }
    if let Ok(mut output) = tail.lock() {
        output.push_str(&entry);
        if output.len() > LOG_TAIL_LIMIT {
            let trim_at = output.len() - LOG_TAIL_LIMIT;
            let boundary = output
                .char_indices()
                .find(|(index, _)| *index >= trim_at)
                .map(|(index, _)| index)
                .unwrap_or(0);
            output.drain(..boundary);
        }
    }
}

fn decode_gradle_error(output: &str, process_succeeded: bool) -> (&'static str, &'static str) {
    let output = output.replace('\u{00a0}', " ");
    if output.contains("Invalid maximum heap size:") {
        return ("failed", "Java rejected the configured Xmx value");
    }
    if output.contains("Invalid initial heap size:")
        || output.contains("Initial heap size set to a larger value than the maximum heap size")
    {
        return ("failed", "Java rejected the configured Xms value");
    }
    if output.contains("java.lang.OutOfMemoryError: Java heap space")
        || output.contains("Could not reserve enough space for")
        || output.contains("GC overhead limit exceeded")
        || output.contains("Daemon stopping because JVM tenured space is exhausted")
    {
        return (
            "failed",
            "Java/Gradle ran out of memory; lower other applications or increase Xmx",
        );
    }
    if output.contains("Could not resolve ")
        || output.contains("Could not GET ")
        || output.contains("Could not HEAD ")
        || output.contains("Network is unreachable")
    {
        return (
            "failed",
            "Gradle could not download a dependency; check internet access or proxy settings",
        );
    }
    if output.contains("java.util.zip.ZipException: error in opening zip file")
        || output.contains("Could not resolve all files for configuration")
    {
        return (
            "failed",
            "Gradle dependency cache appears incomplete or corrupted",
        );
    }
    if output.contains("A fatal error has been detected by the Java Runtime Environment")
        || output.contains("The crash happened outside the Java Virtual Machine in native code")
    {
        return (
            "failed",
            "The Java runtime crashed outside normal Gradle error handling",
        );
    }
    if output.contains("Execution failed for task ':runClient'")
        || output.contains("runClient FAILED")
    {
        return ("failed", "The Minecraft dev client exited with an error");
    }
    if output.contains("BUILD FAILED") || !process_succeeded {
        return (
            "failed",
            "Gradle reported a build or run failure; inspect .axoli/run.log",
        );
    }
    (
        "completed",
        "Minecraft dev client process exited successfully",
    )
}

fn write_run_status(
    status_path: &Path,
    status: &str,
    pid: Option<u32>,
    exit_code: Option<i32>,
    message: &str,
    command: &str,
    project_dir: &Path,
    java_home: &Path,
    username: &str,
    memory: MemoryConfig,
) {
    let pid_value = pid
        .map(|value| value.to_string())
        .unwrap_or_else(|| "null".to_string());
    let exit_value = exit_code
        .map(|value| value.to_string())
        .unwrap_or_else(|| "null".to_string());
    let content = format!(
        "{{\n  \"status\": {},\n  \"pid\": {pid_value},\n  \"exitCode\": {exit_value},\n  \"message\": {},\n  \"command\": {},\n  \"projectDir\": {},\n  \"javaHome\": {},\n  \"username\": {},\n  \"xms\": {},\n  \"xmx\": {},\n  \"updatedAt\": {}\n}}\n",
        json_string(status),
        json_string(message),
        json_string(command),
        json_string(&project_dir.display().to_string()),
        json_string(&java_home.display().to_string()),
        json_string(username),
        json_string(&format!("{}M", memory.initial_mb)),
        json_string(&format!("{}M", memory.maximum_mb)),
        json_string(&unix_timestamp()),
    );
    let temporary = status_path.with_extension("json.tmp");
    if fs::write(&temporary, content).is_ok() {
        let _ = fs::rename(temporary, status_path);
    }
}

fn json_string(value: &str) -> String {
    let mut escaped = String::from("\"");
    for character in value.chars() {
        match character {
            '\\' => escaped.push_str("\\\\"),
            '"' => escaped.push_str("\\\""),
            '\n' => escaped.push_str("\\n"),
            '\r' => escaped.push_str("\\r"),
            '\t' => escaped.push_str("\\t"),
            value if value.is_control() => escaped.push(' '),
            value => escaped.push(value),
        }
    }
    escaped.push('"');
    escaped
}

fn unix_timestamp() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

#[cfg(target_os = "windows")]
fn hide_windows_console(command: &mut Command) {
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(target_os = "windows"))]
fn hide_windows_console(_command: &mut Command) {}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            run_minecraft_client,
            read_run_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running Axoli Creator");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn memory_config_has_safe_bounds() {
        assert_eq!(memory_config(0).initial_mb, MIN_MEMORY_MB);
        assert_eq!(memory_config(0).maximum_mb, MIN_MEMORY_MB);
        assert_eq!(memory_config(4096).initial_mb, 2048);
        assert_eq!(memory_config(4096).maximum_mb, 4096);
    }

    #[test]
    fn account_values_are_stable_and_safe() {
        assert_eq!(configured_username(Some("Dev Player!")), "DevPlayer");
        assert_eq!(
            configured_account_uuid(Some("8667BA71-B85A-4004-AFB4-3E7C7B8C3D16")),
            "8667ba71-b85a-4004-afb4-3e7c7b8c3d16"
        );
        assert_eq!(
            configured_account_uuid(Some("not-a-uuid")),
            "8667ba71-b85a-4004-afb4-3e7c7b8c3d16"
        );
        assert_eq!(configured_account_mode(Some("online")), "online");
        assert_eq!(configured_account_mode(Some("other")), "offline-dev");
    }

    #[test]
    fn run_command_normalization_prefers_wrapper() {
        assert_eq!(normalized_run_command(""), "gradlew.bat runClient");
        assert_eq!(
            normalized_run_command("gradle runClient"),
            "gradlew.bat runClient"
        );
        assert_eq!(
            normalized_run_command("gradlew.bat runClient"),
            "gradlew.bat runClient"
        );
    }

    #[test]
    fn diagnostics_classify_common_gradle_failures() {
        assert_eq!(
            decode_gradle_error("Invalid maximum heap size: -Xmx", false).0,
            "failed"
        );
        assert_eq!(
            decode_gradle_error("Setting user: DevPlayer\nNeoForge mod loading", true).0,
            "completed"
        );
        assert_eq!(decode_gradle_error("BUILD FAILED", false).0, "failed");
    }

    #[test]
    fn generated_paths_cannot_escape_project() {
        assert!(safe_relative_path("src/main/java/Main.java").is_ok());
        assert!(safe_relative_path("../outside.txt").is_err());
        assert!(safe_relative_path("C:/outside.txt").is_err());
    }
}
