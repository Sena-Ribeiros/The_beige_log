// The small back end of The Beige Log: it reads and writes .beigelog files, and
// reads the optional folder of daily time use files. On Android, files are
// reached through the system file picker instead (see android.rs).
// Everything else (forms, charts, insights) lives in the TypeScript front end.

#![cfg_attr(target_os = "android", allow(dead_code))]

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

#[derive(serde::Serialize)]
struct TimeUseFile {
    name: String,
    modified: u64, // milliseconds since 1970
    text: String,
}

/// Reads every .md and .txt file in the time use folder written by the time use
/// audit skill (one file per day). Subfolders are ignored.
#[tauri::command]
fn read_time_use_folder(dir: String) -> Result<Vec<TimeUseFile>, String> {
    let entries = fs::read_dir(&dir).map_err(|e| format!("Could not open {}: {}", dir, e))?;
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if !path.is_file() || (ext != "md" && ext != "txt") {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else { continue };
        let modified = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        out.push(TimeUseFile { name: entry.file_name().to_string_lossy().into_owned(), modified, text });
    }
    Ok(out)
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

/// Saves an exported report. Only report formats are allowed, so this can never overwrite a log.
#[tauri::command]
fn write_report(path: String, contents: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    let ok = target
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| matches!(e.to_ascii_lowercase().as_str(), "html" | "htm" | "doc"))
        .unwrap_or(false);
    if !ok {
        return Err("Reports can only be saved as .html or .doc files.".into());
    }
    fs::write(&target, contents.as_bytes()).map_err(|e| format!("Could not save {}: {}", path, e))
}

#[cfg(target_os = "android")]
mod android;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_android_fs::init()).invoke_handler(tauri::generate_handler![
        android::android_pick_log,
        android::android_create_log,
        android::android_read_log,
        android::android_write_log,
        android::android_forget_log,
        android::android_save_report,
        android::android_set_reminders,
        android::android_test_notification,
        android::android_pick_time_use_files,
    ]);
    #[cfg(not(target_os = "android"))]
    let builder = builder.invoke_handler(tauri::generate_handler![read_log, write_log, read_time_use_folder, write_report]);
    builder
        .run(tauri::generate_context!())
        .expect("error while running The Beige Log");
}
