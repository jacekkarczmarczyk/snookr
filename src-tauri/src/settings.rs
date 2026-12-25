//! The settings of the app (SNKR-183) in a file in the folder of the app: the version for development has a folder of its
//! own, by its identifier. What is in them only the page knows.

use std::{fs, path::PathBuf};

use rfd::FileDialog;
use serde_json::Value;
use tauri::{AppHandle, Manager, WebviewWindow};

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|error| error.to_string())?.join("settings.json"))
}

/// The settings saved; null when there are none yet or they cannot be read
#[tauri::command(async)]
pub fn settings_read(app: AppHandle) -> Result<Value, String> {
    Ok(fs::read_to_string(file(&app)?).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default())
}

#[tauri::command(async)]
pub fn settings_write(app: AppHandle, settings: Value) -> Result<(), String> {
    let file = file(&app)?;
    // whole or not at all: first next to it
    let new = file.with_extension("new");
    let text = serde_json::to_string_pretty(&settings).map_err(|error| error.to_string())?;
    file.parent().map_or(Ok(()), fs::create_dir_all).and_then(|()| fs::write(&new, text)).and_then(|()| fs::rename(&new, &file)).map_err(|error| error.to_string())
}

/// The player shows where Claude Code is; none when they give up
#[tauri::command(async)]
pub fn program_choose(window: WebviewWindow) -> Option<String> {
    let chosen = FileDialog::new().set_parent(&window).add_filter("Claude Code", &["exe", "cmd"]).pick_file()?;
    Some(chosen.display().to_string())
}
