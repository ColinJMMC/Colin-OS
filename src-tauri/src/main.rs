#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod collaboration;
mod runner;
mod workspace;

pub(crate) const SUPPORTED_MINECRAFT_VERSION: &str = "1.21.1";
pub(crate) const SUPPORTED_NEOFORGE_VERSION: &str = "21.1.232";
pub(crate) const MODDEV_GRADLE_VERSION: &str = "2.0.141";
pub(crate) const GRADLE_VERSION: &str = "9.6.1";
pub(crate) const REQUIRED_JAVA_MAJOR: u32 = 21;

use collaboration::{
    collaboration_create_invite, collaboration_host_status, collaboration_revoke_invite,
    collaboration_start_host, collaboration_stop_host,
};
use runner::{read_run_state, run_minecraft_client, stop_minecraft_client};
use workspace::{choose_workspace_folder, create_workspace, load_workspace, save_workspace};

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            run_minecraft_client,
            stop_minecraft_client,
            read_run_state,
            choose_workspace_folder,
            create_workspace,
            load_workspace,
            save_workspace,
            collaboration_start_host,
            collaboration_create_invite,
            collaboration_revoke_invite,
            collaboration_stop_host,
            collaboration_host_status
        ])
        .run(tauri::generate_context!())
        .expect("error while running Axoli Creator");
}
