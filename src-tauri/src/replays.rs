//! The replays (SNKR-184): a file for each match in the folder the player chose, else in the documents, the version for
//! development in a folder of its own. A file is { info, record, … }: what a list shows is read without the rest.

use std::{
    fs,
    path::{Path, PathBuf},
};

use rfd::FileDialog;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager, WebviewWindow};

#[derive(Deserialize)]
struct Head {
    info: Value,
}

#[derive(Serialize)]
pub struct ReplayFile {
    file: String,
    info: Value,
}

fn folder_of(app: &AppHandle, chosen: Option<String>) -> Result<PathBuf, String> {
    if let Some(chosen) = chosen {
        return Ok(PathBuf::from(chosen));
    }
    let name = app.config().product_name.as_deref().unwrap_or("Snookr");
    Ok(app.path().document_dir().map_err(|error| error.to_string())?.join(name))
}

/// A file of the folder itself, never of another one
fn file_of(app: &AppHandle, folder: Option<String>, file: &str) -> Result<PathBuf, String> {
    let plain = Path::new(file).file_name().is_some_and(|name| name == file) && !file.contains(':');
    if !plain {
        return Err(format!("not a name of a file: {file}"));
    }
    Ok(folder_of(app, folder)?.join(file))
}

/// Where the replays are
#[tauri::command(async)]
pub fn replays_folder(app: AppHandle, folder: Option<String>) -> Result<String, String> {
    Ok(folder_of(&app, folder)?.display().to_string())
}

/// The replays in the folder; other files there are left out
#[tauri::command(async)]
pub fn replays_list(app: AppHandle, folder: Option<String>) -> Result<Vec<ReplayFile>, String> {
    let folder = folder_of(&app, folder)?;
    if !folder.exists() {
        return Ok(Vec::new());
    }
    let files = fs::read_dir(&folder).map_err(|error| format!("{}: {error}", folder.display()))?;
    Ok(files
        .flatten()
        .filter(|entry| entry.path().extension().is_some_and(|extension| extension == "json"))
        .filter_map(|entry| {
            let head: Head = serde_json::from_str(&fs::read_to_string(entry.path()).ok()?).ok()?;
            Some(ReplayFile { file: entry.file_name().into_string().ok()?, info: head.info })
        })
        .collect())
}

#[tauri::command(async)]
pub fn replay_read(app: AppHandle, folder: Option<String>, file: String) -> Result<String, String> {
    let path = file_of(&app, folder, &file)?;
    fs::read_to_string(&path).map_err(|error| format!("{}: {error}", path.display()))
}

#[tauri::command(async)]
pub fn replay_write(app: AppHandle, folder: Option<String>, file: String, text: String) -> Result<(), String> {
    let path = file_of(&app, folder, &file)?;
    // whole or not at all: first next to it
    let new = path.with_extension("new");
    path.parent()
        .map_or(Ok(()), fs::create_dir_all)
        .and_then(|()| fs::write(&new, text))
        .and_then(|()| fs::rename(&new, &path))
        .map_err(|error| format!("{}: {error}", path.display()))
}

/// The player chooses a folder; none when they give up
#[tauri::command(async)]
pub fn folder_choose(app: AppHandle, window: WebviewWindow, folder: Option<String>) -> Option<String> {
    let mut dialog = FileDialog::new().set_parent(&window);
    if let Ok(now) = folder_of(&app, folder)
        && now.is_dir()
    {
        dialog = dialog.set_directory(now);
    }
    Some(dialog.pick_folder()?.display().to_string())
}

/// Shows the folder of the replays in the Explorer
#[tauri::command(async)]
pub fn replays_show(app: AppHandle, folder: Option<String>) -> Result<(), String> {
    let folder = folder_of(&app, folder)?;
    fs::create_dir_all(&folder).map_err(|error| format!("{}: {error}", folder.display()))?;
    std::process::Command::new("explorer").arg(&folder).spawn().map(drop).map_err(|error| error.to_string())
}
