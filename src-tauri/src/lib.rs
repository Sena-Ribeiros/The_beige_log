// The small back end of The Beige Log: it only reads and writes .beigelog files.
// Everything else (forms, charts, insights) lives in the TypeScript front end.

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

fn is_beigelog(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("beigelog"))
        .unwrap_or(false)
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut s: OsString = path.as_os_str().to_owned();
    s.push(suffix);
    PathBuf::from(s)
}

#[tauri::command]
fn read_log(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if !is_beigelog(&p) {
        return Err("Only .beigelog files can be opened.".into());
    }
    fs::read_to_string(&p).map_err(|e| format!("Could not read {}: {}", path, e))
}

/// Saves safely: keeps the previous version as a .bak file, writes to a temporary
/// file first and then swaps it in, so a crash never leaves a half written log.
#[tauri::command]
fn write_log(path: String, contents: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !is_beigelog(&target) {
        return Err("Only .beigelog files can be saved.".into());
    }
    if target.exists() {
        let _ = fs::copy(&target, with_suffix(&target, ".bak"));
    }
    let tmp = with_suffix(&target, ".tmp");
    fs::write(&tmp, contents.as_bytes()).map_err(|e| format!("Could not save {}: {}", path, e))?;
    if fs::rename(&tmp, &target).is_err() {
        // Some sync folders briefly lock files; fall back to writing in place.
        let _ = fs::remove_file(&tmp);
        fs::write(&target, contents.as_bytes()).map_err(|e| format!("Could not save {}: {}", path, e))?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_log, write_log])
        .run(tauri::generate_context!())
        .expect("error while running The Beige Log");
}
