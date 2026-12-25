//! The window of the game.

use tauri::WebviewWindow;

/// The window over the whole screen, or back as it was
#[tauri::command]
pub fn window_full_screen(window: WebviewWindow, on: bool) -> Result<(), String> {
    window.set_fullscreen(on).map_err(|error| error.to_string())
}
