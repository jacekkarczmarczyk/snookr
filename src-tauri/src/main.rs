//! Snookr as a desktop app (SNKR-178): the game of the page in a window of its own.

// No console window next to the game
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("the window of the game cannot be opened");
}
