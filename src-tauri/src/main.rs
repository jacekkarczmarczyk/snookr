//! Snookr as a desktop app (SNKR-178): the game of the page in a window of its own, and Claude started by it.

// No console window next to the game
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod claude;
mod job;
mod replays;
mod settings;
mod training;
mod update;
mod window;

use std::sync::Arc;

fn main() {
    tauri::Builder::default()
        .manage(Arc::new(claude::Claude::default()))
        .manage(Arc::new(training::Training::default()))
        .invoke_handler(tauri::generate_handler![
            claude::claude_find,
            claude::claude_models,
            claude::claude_start,
            claude::claude_write,
            claude::claude_answer,
            claude::claude_stop,
            claude::claude_stop_all,
            replays::replays_folder,
            replays::replays_list,
            replays::replay_read,
            replays::replay_write,
            replays::folder_choose,
            replays::replays_show,
            settings::settings_read,
            settings::settings_write,
            settings::program_choose,
            training::training_connect,
            training::training_disconnect,
            training::training_answer,
            update::app_info,
            update::update_latest,
            update::update_install,
            window::window_full_screen,
        ])
        .run(tauri::generate_context!())
        .expect("the window of the game cannot be opened");
}
