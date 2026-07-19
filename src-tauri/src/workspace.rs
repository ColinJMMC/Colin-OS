use crate::{
    GRADLE_VERSION, MODDEV_GRADLE_VERSION, REQUIRED_JAVA_MAJOR, SUPPORTED_MINECRAFT_VERSION,
    SUPPORTED_NEOFORGE_VERSION,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::env;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const GRADLEW: &[u8] = include_bytes!("../resources/gradle-wrapper/gradlew");
const GRADLEW_BAT: &[u8] = include_bytes!("../resources/gradle-wrapper/gradlew.bat");
const GRADLE_WRAPPER_JAR: &[u8] = include_bytes!("../resources/gradle-wrapper/gradle-wrapper.jar");
const GRADLE_WRAPPER_PROPERTIES: &[u8] =
    include_bytes!("../resources/gradle-wrapper/gradle-wrapper.properties");

#[derive(Debug, Deserialize)]
pub(crate) struct ProjectFile {
    pub(crate) path: String,
    pub(crate) bytes: Vec<u8>,
}

pub(crate) struct WorkspaceSpec<'a> {
    pub(crate) name: &'a str,
    pub(crate) mod_id: &'a str,
    pub(crate) package_name: &'a str,
    pub(crate) game_dir: &'a Path,
    pub(crate) memory_mb: u32,
}

#[tauri::command]
pub(crate) fn create_workspace(
    project_dir: String,
    manifest_json: String,
) -> Result<String, String> {
    let project_dir = resolve_absolute_workspace_dir(&project_dir, false)?;
    let manifest = parse_manifest(&manifest_json)?;
    let manifest_path = workspace_manifest_path(&project_dir);
    if manifest_path.exists() {
        return Err(format!(
            "Workspace manifest '{}' already exists; use save_workspace to update it",
            manifest_path.display()
        ));
    }
    fs::create_dir_all(project_dir.join(".axoli")).map_err(|error| {
        format!(
            "Cannot create Axoli workspace directory '{}': {error}",
            project_dir.display()
        )
    })?;
    write_manifest(&manifest_path, &manifest)
}

#[tauri::command]
pub(crate) fn load_workspace(project_dir: String) -> Result<String, String> {
    let project_dir = resolve_absolute_workspace_dir(&project_dir, true)?;
    let manifest_path = workspace_manifest_path(&project_dir);
    let manifest_json = fs::read_to_string(&manifest_path).map_err(|error| {
        format!(
            "This folder has no readable Axoli workspace manifest at '{}': {error}",
            manifest_path.display()
        )
    })?;
    let manifest = parse_manifest(&manifest_json)?;
    serialize_manifest(&manifest, &manifest_path)
}

#[tauri::command]
pub(crate) fn save_workspace(project_dir: String, manifest_json: String) -> Result<String, String> {
    let project_dir = resolve_absolute_workspace_dir(&project_dir, true)?;
    let manifest = parse_manifest(&manifest_json)?;
    let manifest_path = workspace_manifest_path(&project_dir);
    write_manifest(&manifest_path, &manifest)
}

#[tauri::command]
pub(crate) fn choose_workspace_folder() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        choose_windows_workspace_folder()
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Native workspace folder selection is currently available on Windows only.".to_string())
    }
}

#[cfg(target_os = "windows")]
fn choose_windows_workspace_folder() -> Result<Option<String>, String> {
    use std::ffi::c_void;
    use windows_sys::Win32::System::Com::CoTaskMemFree;
    use windows_sys::Win32::UI::Shell::{
        SHBrowseForFolderW, SHGetPathFromIDListW, BIF_NEWDIALOGSTYLE, BIF_RETURNONLYFSDIRS,
        BROWSEINFOW,
    };

    let title = wide_null("Choose a workspace folder");
    let mut display_name = [0u16; 260];
    let browse_info = BROWSEINFOW {
        hwndOwner: std::ptr::null_mut(),
        pidlRoot: std::ptr::null_mut(),
        pszDisplayName: display_name.as_mut_ptr(),
        lpszTitle: title.as_ptr(),
        ulFlags: BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE,
        lpfn: None,
        lParam: 0,
        iImage: 0,
    };

    let item_id_list = unsafe { SHBrowseForFolderW(&browse_info) };
    if item_id_list.is_null() {
        return Ok(None);
    }

    let mut path = [0u16; 32768];
    let resolved = unsafe { SHGetPathFromIDListW(item_id_list, path.as_mut_ptr()) != 0 };
    unsafe {
        CoTaskMemFree(item_id_list.cast::<c_void>());
    }
    if !resolved {
        return Err("Windows returned a folder without a readable absolute path.".to_string());
    }

    let length = path
        .iter()
        .position(|unit| *unit == 0)
        .unwrap_or(path.len());
    let selected = String::from_utf16(&path[..length])
        .map_err(|_| "The selected workspace path contains unsupported characters.".to_string())?;
    let selected_path = PathBuf::from(selected.trim());
    if !selected_path.is_absolute() || !selected_path.is_dir() {
        return Err(
            "The selected workspace location is not an accessible absolute folder.".to_string(),
        );
    }

    Ok(Some(display_path(&selected_path)))
}

#[cfg(target_os = "windows")]
fn wide_null(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

pub(crate) fn prepare_workspace(
    project_dir: &Path,
    spec: &WorkspaceSpec<'_>,
    files: &[ProjectFile],
) -> Result<(), String> {
    validate_identity(spec.mod_id, spec.package_name)?;
    reject_symlink_ancestors(project_dir)?;
    fs::create_dir_all(project_dir).map_err(|error| {
        format!(
            "Cannot create NeoForge workspace '{}': {error}",
            project_dir.display()
        )
    })?;
    reject_symlink(project_dir, "workspace root")?;

    write_generated_files(project_dir, files)?;
    write_canonical_wrapper(project_dir)?;
    ensure_workspace_directories(project_dir, spec.game_dir)?;
    ensure_base_files(project_dir, spec)?;
    normalize_workspace(project_dir, spec)?;
    validate_workspace_layout(project_dir)?;
    mirror_generated_manifest(project_dir)?;
    Ok(())
}

fn write_generated_files(project_dir: &Path, files: &[ProjectFile]) -> Result<(), String> {
    for file in files {
        let relative = safe_relative_path(&file.path)?;
        if is_protected_runtime_path(&relative) {
            return Err(format!(
                "Generated file '{}' targets Axoli run-state data and was rejected",
                file.path
            ));
        }
        let destination = checked_destination(project_dir, &relative)?;
        write_file_atomic(&destination, &file.bytes)?;
    }
    Ok(())
}

fn is_protected_runtime_path(relative: &Path) -> bool {
    let normalized = relative
        .to_string_lossy()
        .replace('\\', "/")
        .to_ascii_lowercase();
    matches!(
        normalized.as_str(),
        ".axoli/run.log" | ".axoli/run-status.json" | ".axoli/run.lock" | ".axoli/workspace.json"
    )
}

fn write_canonical_wrapper(project_dir: &Path) -> Result<(), String> {
    let resources = [
        ("gradlew", GRADLEW),
        ("gradlew.bat", GRADLEW_BAT),
        ("gradle/wrapper/gradle-wrapper.jar", GRADLE_WRAPPER_JAR),
        (
            "gradle/wrapper/gradle-wrapper.properties",
            GRADLE_WRAPPER_PROPERTIES,
        ),
    ];
    for (relative, bytes) in resources {
        let destination = checked_destination(project_dir, Path::new(relative))?;
        write_file_atomic(&destination, bytes)?;
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let gradlew = project_dir.join("gradlew");
        let mut permissions = fs::metadata(&gradlew)
            .map_err(|error| format!("Cannot inspect '{}': {error}", gradlew.display()))?
            .permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(&gradlew, permissions)
            .map_err(|error| format!("Cannot make '{}' executable: {error}", gradlew.display()))?;
    }
    Ok(())
}

fn ensure_workspace_directories(project_dir: &Path, game_dir: &Path) -> Result<(), String> {
    for relative in [
        Path::new(".axoli"),
        Path::new("src/main/java"),
        Path::new("src/main/resources/META-INF"),
        game_dir,
    ] {
        let destination = checked_destination(project_dir, relative)?;
        fs::create_dir_all(&destination).map_err(|error| {
            format!(
                "Cannot create workspace directory '{}': {error}",
                destination.display()
            )
        })?;
    }
    Ok(())
}

fn ensure_base_files(project_dir: &Path, spec: &WorkspaceSpec<'_>) -> Result<(), String> {
    let class_name = mod_class_name(spec.mod_id);
    let package_path = spec.package_name.replace('.', "/");
    let files = [
        ("settings.gradle".to_string(), default_settings_gradle(spec)),
        ("build.gradle".to_string(), default_build_gradle(spec)),
        (
            "gradle.properties".to_string(),
            default_gradle_properties(spec),
        ),
        ("mcreator.gradle".to_string(), String::new()),
        (
            "src/main/resources/META-INF/neoforge.mods.toml".to_string(),
            default_mods_toml(spec),
        ),
        (
            "src/main/resources/pack.mcmeta".to_string(),
            format!(
                "{{\n  \"pack\": {{\n    \"pack_format\": 34,\n    \"description\": \"{} resources\"\n  }}\n}}\n",
                json_escape(spec.name)
            ),
        ),
        (
            format!("src/main/java/{package_path}/{class_name}.java"),
            default_mod_class(spec, &class_name),
        ),
    ];

    for (relative, content) in files {
        let destination = checked_destination(project_dir, Path::new(&relative))?;
        if !destination.exists() {
            write_file_atomic(&destination, content.as_bytes())?;
        }
    }
    Ok(())
}

fn normalize_workspace(project_dir: &Path, spec: &WorkspaceSpec<'_>) -> Result<(), String> {
    let build_path = project_dir.join("build.gradle");
    let build = read_utf8(&build_path, "build.gradle")?;
    write_file_atomic(&build_path, normalize_build_gradle(&build)?.as_bytes())?;

    let settings_path = project_dir.join("settings.gradle");
    let settings = read_utf8(&settings_path, "settings.gradle")?;
    write_file_atomic(
        &settings_path,
        normalize_settings_gradle(&settings, spec).as_bytes(),
    )?;

    let properties_path = project_dir.join("gradle.properties");
    let properties = read_utf8(&properties_path, "gradle.properties")?;
    write_file_atomic(
        &properties_path,
        rewrite_gradle_properties(&properties, spec.memory_mb).as_bytes(),
    )?;

    let mods_path = project_dir.join("src/main/resources/META-INF/neoforge.mods.toml");
    let mods = read_utf8(&mods_path, "neoforge.mods.toml")?;
    let normalized_mods = if mods.contains("${") {
        default_mods_toml(spec)
    } else {
        rewrite_mod_dependency_ranges(&mods)
    };
    write_file_atomic(&mods_path, normalized_mods.as_bytes())?;
    Ok(())
}

fn normalize_build_gradle(build: &str) -> Result<String, String> {
    let mut inside_neoforge = false;
    let mut depth = 0i32;
    let mut neoforge_version_replaced = false;
    let mut moddev_replaced = false;
    let mut toolchain_replaced = false;
    let mut client_run_seen = false;
    let mut lines = Vec::new();

    for line in build.lines() {
        let trimmed = line.trim();
        if !inside_neoforge && trimmed.starts_with("neoForge") && trimmed.ends_with('{') {
            inside_neoforge = true;
        }
        if inside_neoforge && trimmed == "client()" {
            client_run_seen = true;
        }

        let indent = &line[..line.len() - line.trim_start().len()];
        let output = if trimmed.contains("id 'net.neoforged.moddev' version")
            || trimmed.contains("id \"net.neoforged.moddev\" version")
        {
            moddev_replaced = true;
            format!("{indent}id 'net.neoforged.moddev' version '{MODDEV_GRADLE_VERSION}'")
        } else if trimmed.starts_with("java.toolchain.languageVersion") {
            toolchain_replaced = true;
            format!(
                "{indent}java.toolchain.languageVersion = JavaLanguageVersion.of({REQUIRED_JAVA_MAJOR})"
            )
        } else if inside_neoforge && trimmed.starts_with("version =") && !neoforge_version_replaced
        {
            neoforge_version_replaced = true;
            format!("{indent}version = '{SUPPORTED_NEOFORGE_VERSION}'")
        } else {
            line.to_string()
        };
        lines.push(output);

        depth += line.chars().filter(|character| *character == '{').count() as i32;
        depth -= line.chars().filter(|character| *character == '}').count() as i32;
        if inside_neoforge && depth <= 0 {
            inside_neoforge = false;
        }
    }

    let missing = [
        (!moddev_replaced).then_some("ModDevGradle plugin"),
        (!toolchain_replaced).then_some("Java 21 toolchain"),
        (!neoforge_version_replaced).then_some("NeoForge version block"),
        (!client_run_seen).then_some("NeoForge client run"),
    ]
    .into_iter()
    .flatten()
    .collect::<Vec<_>>();
    if !missing.is_empty() {
        return Err(format!(
            "Generated build.gradle is incomplete for Minecraft {SUPPORTED_MINECRAFT_VERSION}: missing {}",
            missing.join(", ")
        ));
    }
    Ok(join_preserving_final_newline(&lines, build))
}

fn normalize_settings_gradle(settings: &str, spec: &WorkspaceSpec<'_>) -> String {
    let mut plugin_replaced = false;
    let mut project_name_replaced = false;
    let mut lines = Vec::new();
    for line in settings.lines() {
        let trimmed = line.trim();
        let indent = &line[..line.len() - line.trim_start().len()];
        if trimmed.contains("org.gradle.toolchains.foojay-resolver-convention") {
            plugin_replaced = true;
            lines.push(format!(
                "{indent}id 'org.gradle.toolchains.foojay-resolver-convention' version '1.0.0'"
            ));
        } else if trimmed.starts_with("rootProject.name") {
            project_name_replaced = true;
            lines.push(format!(
                "{indent}rootProject.name = '{}'",
                gradle_escape(spec.mod_id)
            ));
        } else {
            lines.push(line.to_string());
        }
    }
    if !plugin_replaced {
        lines.push(String::new());
        lines.push("plugins {".to_string());
        lines.push(
            "    id 'org.gradle.toolchains.foojay-resolver-convention' version '1.0.0'".to_string(),
        );
        lines.push("}".to_string());
    }
    if !project_name_replaced {
        lines.push(format!(
            "rootProject.name = '{}'",
            gradle_escape(spec.mod_id)
        ));
    }
    join_preserving_final_newline(&lines, settings)
}

fn rewrite_gradle_properties(properties: &str, memory_mb: u32) -> String {
    let replacements = [
        (
            "org.gradle.jvmargs",
            format!("org.gradle.jvmargs=-Xmx{memory_mb}M -Dfile.encoding=UTF-8"),
        ),
        (
            "minecraft_version",
            format!("minecraft_version={SUPPORTED_MINECRAFT_VERSION}"),
        ),
        (
            "neoforge_version",
            format!("neoforge_version={SUPPORTED_NEOFORGE_VERSION}"),
        ),
    ];
    let mut seen = [false; 3];
    let mut lines = Vec::new();
    for line in properties.lines() {
        let key = line.split_once('=').map(|(key, _)| key.trim());
        if let Some(index) = replacements
            .iter()
            .position(|(candidate, _)| Some(*candidate) == key)
        {
            seen[index] = true;
            lines.push(replacements[index].1.clone());
        } else {
            lines.push(line.to_string());
        }
    }
    for (index, (_, replacement)) in replacements.iter().enumerate() {
        if !seen[index] {
            lines.push(replacement.clone());
        }
    }
    join_preserving_final_newline(&lines, properties)
}

fn rewrite_mod_dependency_ranges(mods: &str) -> String {
    let mut block = Vec::new();
    let mut output = Vec::new();
    for line in mods.lines() {
        if line.trim_start().starts_with("[[dependencies.") && !block.is_empty() {
            output.extend(normalize_dependency_block(&block));
            block.clear();
        }
        block.push(line.to_string());
    }
    output.extend(normalize_dependency_block(&block));
    join_preserving_final_newline(&output, mods)
}

fn normalize_dependency_block(block: &[String]) -> Vec<String> {
    let joined = block.join("\n");
    let target = if joined
        .lines()
        .any(|line| toml_value(line, "modId") == Some("neoforge"))
    {
        Some(format!("[{SUPPORTED_NEOFORGE_VERSION},)"))
    } else if joined
        .lines()
        .any(|line| toml_value(line, "modId") == Some("minecraft"))
    {
        Some(format!("[{SUPPORTED_MINECRAFT_VERSION}]"))
    } else {
        None
    };
    block
        .iter()
        .map(|line| {
            if let Some(target) = &target {
                if line.trim_start().starts_with("versionRange") {
                    let indent = &line[..line.len() - line.trim_start().len()];
                    return format!("{indent}versionRange=\"{target}\"");
                }
            }
            line.clone()
        })
        .collect()
}

fn toml_value<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let (candidate, value) = line.split_once('=')?;
    if candidate.trim() != key {
        return None;
    }
    Some(value.trim().trim_matches(['\'', '"']))
}

fn validate_workspace_layout(project_dir: &Path) -> Result<(), String> {
    let required = [
        "settings.gradle",
        "build.gradle",
        "gradle.properties",
        "gradlew",
        "gradlew.bat",
        "gradle/wrapper/gradle-wrapper.jar",
        "gradle/wrapper/gradle-wrapper.properties",
        "src/main/resources/META-INF/neoforge.mods.toml",
    ];
    let missing = required
        .iter()
        .filter(|relative| !project_dir.join(relative).is_file())
        .copied()
        .collect::<Vec<_>>();
    if !missing.is_empty() {
        return Err(format!(
            "NeoForge workspace '{}' is incomplete; missing {}",
            project_dir.display(),
            missing.join(", ")
        ));
    }

    let wrapper_jar = fs::read(project_dir.join("gradle/wrapper/gradle-wrapper.jar"))
        .map_err(|error| format!("Cannot read Gradle wrapper JAR: {error}"))?;
    if wrapper_jar.len() < 10_000 || !wrapper_jar.starts_with(b"PK") {
        return Err("Gradle wrapper JAR is missing or corrupt; recreate the workspace".to_string());
    }
    let wrapper_properties = read_utf8(
        &project_dir.join("gradle/wrapper/gradle-wrapper.properties"),
        "Gradle wrapper properties",
    )?;
    if !wrapper_properties.contains(&format!("gradle-{GRADLE_VERSION}-bin.zip")) {
        return Err(format!(
            "Gradle wrapper must use Gradle {GRADLE_VERSION} for the fixed NeoForge target"
        ));
    }
    Ok(())
}

fn mirror_generated_manifest(project_dir: &Path) -> Result<(), String> {
    let generated_path = project_dir.join("axoli.workspace.json");
    if !generated_path.is_file() {
        return Ok(());
    }
    let manifest_json = fs::read_to_string(&generated_path).map_err(|error| {
        format!(
            "Cannot read generated workspace manifest '{}': {error}",
            generated_path.display()
        )
    })?;
    let manifest = parse_manifest(&manifest_json)?;
    write_manifest(&workspace_manifest_path(project_dir), &manifest)?;
    Ok(())
}

fn workspace_manifest_path(project_dir: &Path) -> PathBuf {
    project_dir.join(".axoli/workspace.json")
}

fn resolve_absolute_workspace_dir(raw_path: &str, must_exist: bool) -> Result<PathBuf, String> {
    let supplied = PathBuf::from(raw_path.trim());
    if supplied.as_os_str().is_empty() || !supplied.is_absolute() {
        return Err("Workspace persistence requires a non-empty absolute project_dir".to_string());
    }
    let path = strip_windows_verbatim_prefix(supplied);
    reject_symlink_ancestors(&path)?;
    if must_exist && !path.is_dir() {
        return Err(format!(
            "Workspace directory '{}' does not exist or is not a directory",
            path.display()
        ));
    }
    if path.exists() {
        reject_symlink(&path, "workspace root")?;
    }
    Ok(path)
}

fn parse_manifest(manifest_json: &str) -> Result<Value, String> {
    let manifest: Value = serde_json::from_str(manifest_json)
        .map_err(|error| format!("Workspace manifest is not valid JSON: {error}"))?;
    if !manifest.is_object() {
        return Err("Workspace manifest must be a JSON object".to_string());
    }
    Ok(manifest)
}

fn serialize_manifest(manifest: &Value, path: &Path) -> Result<String, String> {
    serde_json::to_string_pretty(manifest)
        .map(|json| format!("{json}\n"))
        .map_err(|error| format!("Cannot serialize '{}': {error}", path.display()))
}

fn write_manifest(path: &Path, manifest: &Value) -> Result<String, String> {
    let json = serialize_manifest(manifest, path)?;
    write_file_atomic(path, json.as_bytes())?;
    Ok(json)
}

fn default_settings_gradle(spec: &WorkspaceSpec<'_>) -> String {
    format!(
        "pluginManagement {{\n    repositories {{\n        mavenLocal()\n        gradlePluginPortal()\n        maven {{ url = 'https://maven.neoforged.net/releases' }}\n    }}\n}}\n\nplugins {{\n    id 'org.gradle.toolchains.foojay-resolver-convention' version '1.0.0'\n}}\n\nrootProject.name = '{}'\n",
        gradle_escape(spec.mod_id)
    )
}

fn default_build_gradle(spec: &WorkspaceSpec<'_>) -> String {
    let game_dir = gradle_escape(&spec.game_dir.to_string_lossy().replace('\\', "/"));
    format!(
        "plugins {{\n    id 'eclipse'\n    id 'net.neoforged.moddev' version '{MODDEV_GRADLE_VERSION}'\n}}\n\nversion = '1.0.0'\ngroup = '{}'\nbase.archivesName = \"{}\"\n\njava.toolchain.languageVersion = JavaLanguageVersion.of({REQUIRED_JAVA_MAJOR})\n\nneoForge {{\n    version = '{SUPPORTED_NEOFORGE_VERSION}'\n\n    runs {{\n        client {{\n            client()\n            gameDirectory = project.file('{game_dir}')\n\n            def axoliJvmOptions = System.getenv('AXOLI_JVM_OPTIONS') ?: System.getenv('MCREATOR_JVM_OPTIONS')\n            if (axoliJvmOptions) {{\n                axoliJvmOptions.split(\"\\\\s+\").findAll {{ it.trim() }}.each {{ arg ->\n                    jvmArgument(arg)\n                }}\n            }}\n\n            def axoliDevUsername = System.getenv('AXOLI_TEST_USERNAME') ?: 'Dev'\n            def axoliDevUuid = System.getenv('AXOLI_TEST_UUID') ?: '8667ba71-b85a-4004-afb4-3e7c7b8c3d16'\n            programArgument '--username'\n            programArgument axoliDevUsername\n            programArgument '--uuid'\n            programArgument axoliDevUuid\n        }}\n        server {{\n            server()\n            gameDirectory = project.file('run/server')\n        }}\n\n        configureEach {{\n            systemProperty 'forge.logging.markers', 'REGISTRIES'\n            logLevel = org.slf4j.event.Level.DEBUG\n        }}\n    }}\n\n    mods {{\n        \"{}\" {{\n            sourceSet sourceSets.main\n        }}\n    }}\n}}\n\ntasks.withType(JavaCompile).configureEach {{\n    options.encoding = 'UTF-8'\n}}\n\napply from: 'mcreator.gradle'\n",
        gradle_escape(spec.package_name),
        gradle_escape(spec.mod_id),
        gradle_escape(spec.mod_id)
    )
}

fn default_gradle_properties(spec: &WorkspaceSpec<'_>) -> String {
    format!(
        "org.gradle.jvmargs=-Xmx{}M -Dfile.encoding=UTF-8\norg.gradle.daemon=true\norg.gradle.parallel=true\norg.gradle.caching=true\norg.gradle.configuration-cache=true\n\nminecraft_version={SUPPORTED_MINECRAFT_VERSION}\nneoforge_version={SUPPORTED_NEOFORGE_VERSION}\n\nmod_id={}\nmod_name={}\nmod_license=All Rights Reserved\nmod_version=1.0.0\nmod_group_id={}\nmod_authors=Axoli Creator\nmod_description=Generated with Axoli Creator.\n",
        spec.memory_mb,
        spec.mod_id,
        properties_escape(spec.name),
        spec.package_name
    )
}

fn default_mods_toml(spec: &WorkspaceSpec<'_>) -> String {
    format!(
        "modLoader=\"javafml\"\nloaderVersion=\"[4,)\"\nlicense=\"All Rights Reserved\"\n\n[[mods]]\nmodId=\"{}\"\nversion=\"1.0.0\"\ndisplayName=\"{}\"\nauthors=\"Axoli Creator\"\ndescription='''Generated with Axoli Creator.'''\n\n[[dependencies.{}]]\nmodId=\"neoforge\"\ntype=\"required\"\nversionRange=\"[{SUPPORTED_NEOFORGE_VERSION},)\"\nordering=\"NONE\"\nside=\"BOTH\"\n\n[[dependencies.{}]]\nmodId=\"minecraft\"\ntype=\"required\"\nversionRange=\"[{SUPPORTED_MINECRAFT_VERSION}]\"\nordering=\"NONE\"\nside=\"BOTH\"\n",
        spec.mod_id,
        toml_basic_escape(spec.name),
        spec.mod_id,
        spec.mod_id,
    )
}

fn default_mod_class(spec: &WorkspaceSpec<'_>, class_name: &str) -> String {
    format!(
        "package {};\n\nimport net.neoforged.fml.common.Mod;\n\n@Mod({class_name}.MOD_ID)\npublic final class {class_name} {{\n    public static final String MOD_ID = \"{}\";\n\n    public {class_name}() {{\n    }}\n}}\n",
        spec.package_name, spec.mod_id
    )
}

fn mod_class_name(mod_id: &str) -> String {
    let mut output = String::new();
    for part in mod_id.split('_').filter(|part| !part.is_empty()) {
        let mut characters = part.chars();
        if let Some(first) = characters.next() {
            output.push(first.to_ascii_uppercase());
            output.extend(characters);
        }
    }
    output.push_str("Mod");
    output
}

fn validate_identity(mod_id: &str, package_name: &str) -> Result<(), String> {
    let valid_mod_id = (2..=64).contains(&mod_id.len())
        && mod_id.chars().all(|character| {
            character.is_ascii_lowercase() || character.is_ascii_digit() || character == '_'
        })
        && mod_id
            .chars()
            .next()
            .is_some_and(|character| character.is_ascii_lowercase());
    if !valid_mod_id {
        return Err(
            "modId must be 2-64 lowercase ASCII letters, digits, or underscores and start with a letter"
                .to_string(),
        );
    }
    let valid_package = package_name.split('.').all(|segment| {
        !segment.is_empty()
            && segment
                .chars()
                .next()
                .is_some_and(|character| character.is_ascii_alphabetic() || character == '_')
            && segment
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || character == '_')
    });
    if !valid_package || !package_name.contains('.') {
        return Err(
            "packageName must contain at least two valid Java identifier segments".to_string(),
        );
    }
    Ok(())
}

pub(crate) fn resolve_project_dir(raw_path: &str) -> Result<PathBuf, String> {
    let supplied = PathBuf::from(raw_path.trim());
    if supplied.as_os_str().is_empty() {
        return Err("The workspace directory is empty".to_string());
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
    Ok(strip_windows_verbatim_prefix(path))
}

pub(crate) fn safe_relative_path(path: &str) -> Result<PathBuf, String> {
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

fn checked_destination(project_dir: &Path, relative: &Path) -> Result<PathBuf, String> {
    let relative_text = relative.to_string_lossy();
    let relative = safe_relative_path(&relative_text)?;
    let destination = project_dir.join(&relative);
    let mut current = project_dir.to_path_buf();
    for component in relative.components() {
        current.push(component.as_os_str());
        if current.exists() {
            reject_symlink(&current, "workspace path")?;
        }
    }
    Ok(destination)
}

fn reject_symlink(path: &Path, label: &str) -> Result<(), String> {
    let metadata = fs::symlink_metadata(path)
        .map_err(|error| format!("Cannot inspect {label} '{}': {error}", path.display()))?;
    if metadata.file_type().is_symlink() {
        return Err(format!(
            "Refusing to write through symlinked {label} '{}'",
            path.display()
        ));
    }
    Ok(())
}

fn reject_symlink_ancestors(path: &Path) -> Result<(), String> {
    let mut ancestors = path.ancestors().collect::<Vec<_>>();
    ancestors.reverse();
    for ancestor in ancestors {
        if ancestor.exists() {
            reject_symlink(ancestor, "workspace path")?;
        }
    }
    Ok(())
}

pub(crate) fn write_file_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        reject_symlink_ancestors(parent)?;
        fs::create_dir_all(parent)
            .map_err(|error| format!("Cannot create directory '{}': {error}", parent.display()))?;
    }
    if path.exists() {
        reject_symlink(path, "file")?;
    }
    let temporary = temporary_path(path);
    let result = (|| {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| {
                format!(
                    "Cannot create temporary file '{}': {error}",
                    temporary.display()
                )
            })?;
        file.write_all(bytes)
            .and_then(|_| file.sync_all())
            .map_err(|error| format!("Cannot write '{}': {error}", temporary.display()))?;
        drop(file);
        replace_file(&temporary, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

#[cfg(target_os = "windows")]
fn replace_file(temporary: &Path, destination: &Path) -> Result<(), String> {
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };

    let temporary = wide_path(temporary);
    let destination = wide_path(destination);
    let moved = unsafe {
        MoveFileExW(
            temporary.as_ptr(),
            destination.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if moved == 0 {
        return Err(format!(
            "Cannot atomically replace '{}': {}",
            PathBuf::from(String::from_utf16_lossy(
                &destination[..destination.len().saturating_sub(1)]
            ))
            .display(),
            std::io::Error::last_os_error()
        ));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn wide_path(path: &Path) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    path.as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

#[cfg(not(target_os = "windows"))]
fn replace_file(temporary: &Path, destination: &Path) -> Result<(), String> {
    fs::rename(temporary, destination).map_err(|error| {
        format!(
            "Cannot atomically replace '{}' with '{}': {error}",
            destination.display(),
            temporary.display()
        )
    })
}

pub(crate) fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let mut bytes = serde_json::to_vec_pretty(value)
        .map_err(|error| format!("Cannot serialize '{}': {error}", path.display()))?;
    bytes.push(b'\n');
    write_file_atomic(path, &bytes)
}

fn temporary_path(path: &Path) -> PathBuf {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();
    path.with_file_name(format!(".{name}.axoli-{}-{nonce}.tmp", std::process::id()))
}

fn read_utf8(path: &Path, label: &str) -> Result<String, String> {
    fs::read_to_string(path)
        .map_err(|error| format!("Cannot read {label} at '{}': {error}", path.display()))
}

pub(crate) fn display_path(path: &Path) -> String {
    strip_windows_verbatim_prefix(path.to_path_buf())
        .to_string_lossy()
        .into_owned()
}

pub(crate) fn unix_timestamp() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

pub(crate) fn strip_windows_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        let value = path.to_string_lossy();
        if let Some(rest) = value.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{rest}"));
        }
        if let Some(rest) = value.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path
}

fn join_preserving_final_newline(lines: &[String], original: &str) -> String {
    let mut output = lines.join("\n");
    if original.ends_with('\n') || !output.is_empty() {
        output.push('\n');
    }
    output
}

fn gradle_escape(value: &str) -> String {
    value.replace('\\', "\\\\").replace('\'', "\\'")
}

fn properties_escape(value: &str) -> String {
    value.replace(['\r', '\n'], " ").replace('=', "\\=")
}

fn json_escape(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\r', '\n'], " ")
}

fn toml_basic_escape(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\r', '\n'], " ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_paths_cannot_escape_or_replace_runtime_state() {
        assert!(safe_relative_path("src/main/java/Main.java").is_ok());
        assert!(safe_relative_path("../outside.txt").is_err());
        assert!(safe_relative_path("C:/outside.txt").is_err());
        assert!(is_protected_runtime_path(Path::new(".axoli/run.log")));
    }

    #[test]
    fn generated_workspace_is_normalized_to_fixed_versions() {
        let build = "plugins {\n    id 'net.neoforged.moddev' version '2.0.1'\n}\njava.toolchain.languageVersion = JavaLanguageVersion.of(17)\nneoForge {\n    version = '21.1.1'\n    runs {\n        client {\n            client()\n        }\n    }\n}\n";
        let normalized = normalize_build_gradle(build).expect("complete build script");
        assert!(normalized.contains("version '2.0.141'"));
        assert!(normalized.contains("JavaLanguageVersion.of(21)"));
        assert!(normalized.contains("version = '21.1.232'"));

        let properties =
            "org.gradle.jvmargs=-Xmx1G\nminecraft_version=1.21.11\nneoforge_version=21.11.42\n";
        let normalized = rewrite_gradle_properties(properties, 8192);
        assert!(normalized.contains("org.gradle.jvmargs=-Xmx8192M"));
        assert!(normalized.contains("minecraft_version=1.21.1"));
        assert!(normalized.contains("neoforge_version=21.1.232"));
    }

    #[test]
    fn dependency_ranges_follow_mod_id_not_block_order() {
        let mods = r#"[[dependencies.demo]]
modId="minecraft"
versionRange="[1.21.9]"

[[dependencies.demo]]
modId="optional_api"
versionRange="[1,)"

[[dependencies.demo]]
modId="neoforge"
versionRange="[99,)"
"#;
        let normalized = rewrite_mod_dependency_ranges(mods);
        assert!(normalized.contains("modId=\"minecraft\"\nversionRange=\"[1.21.1]\""));
        assert!(normalized.contains("modId=\"optional_api\"\nversionRange=\"[1,)\""));
        assert!(normalized.contains("modId=\"neoforge\"\nversionRange=\"[21.1.232,)\""));
    }

    #[test]
    fn generated_mod_manifest_is_concrete_neoforge_toml() {
        let spec = WorkspaceSpec {
            name: "Test Workspace",
            mod_id: "test_workspace",
            package_name: "com.axoli.testworkspace",
            game_dir: Path::new("run/client"),
            memory_mb: 4096,
        };
        let manifest = default_mods_toml(&spec);
        assert!(!manifest.contains("${"));
        assert!(manifest.contains("modId=\"test_workspace\""));
        assert!(manifest.contains("[[dependencies.test_workspace]]"));
        assert!(manifest.contains("displayName=\"Test Workspace\""));
    }

    #[test]
    fn canonical_wrapper_targets_gradle_9_6_1() {
        let properties = std::str::from_utf8(GRADLE_WRAPPER_PROPERTIES).expect("UTF-8 properties");
        assert!(properties.contains("gradle-9.6.1-bin.zip"));
        assert!(GRADLE_WRAPPER_JAR.starts_with(b"PK"));
        assert!(GRADLE_WRAPPER_JAR.len() > 10_000);
    }

    #[test]
    fn identity_validation_matches_neoforge_constraints() {
        assert!(validate_identity("crazy_swords", "akerun.crazyswords").is_ok());
        assert!(validate_identity("Crazy-Swords", "akerun.crazyswords").is_err());
        assert!(validate_identity("crazy_swords", "single").is_err());
    }

    #[test]
    fn persistence_requires_absolute_paths_and_preserves_last_good_manifest() {
        assert!(create_workspace("relative/path".to_string(), "{}".to_string()).is_err());

        let root = env::temp_dir().join(format!(
            "axoli-workspace-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .expect("clock")
                .as_nanos()
        ));
        let root_text = root.to_string_lossy().into_owned();
        let created = create_workspace(
            root_text.clone(),
            r#"{"name":"First","elements":[]}"#.to_string(),
        )
        .expect("workspace created");
        assert!(created.contains("\"First\""));
        assert_eq!(
            load_workspace(root_text.clone()).expect("workspace loaded"),
            created
        );

        assert!(save_workspace(root_text.clone(), "not json".to_string()).is_err());
        assert_eq!(
            load_workspace(root_text.clone()).expect("last good manifest"),
            created
        );

        let saved = save_workspace(
            root_text.clone(),
            r#"{"name":"Second","elements":[1]}"#.to_string(),
        )
        .expect("workspace saved");
        assert!(saved.contains("\"Second\""));
        assert_eq!(load_workspace(root_text).expect("saved workspace"), saved);
        fs::remove_dir_all(root).expect("remove test workspace");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn verbatim_windows_paths_are_made_batch_safe() {
        assert_eq!(
            strip_windows_verbatim_prefix(PathBuf::from(
                r"\\?\C:\Program Files\Amazon Corretto\jdk1.8.0_482"
            )),
            PathBuf::from(r"C:\Program Files\Amazon Corretto\jdk1.8.0_482")
        );
    }
}
