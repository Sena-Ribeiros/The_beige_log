// Android: the phone reaches files through the system file picker (the Storage
// Access Framework), which also lists Google Drive. A picked file is remembered
// as a "content://" address with a lasting permission, so the app can reopen and
// save the same .beigelog file the computer uses, without a Drive account login
// inside the app.
//
// The front end keeps each address as a small JSON string (the plugin's FsUri) in
// the place where the desktop app keeps a file path.

use tauri::{AppHandle, Manager};
use tauri_plugin_android_fs::{AndroidFsExt, FsUri};

#[derive(serde::Serialize)]
pub struct Picked {
    path: String, // FsUri as JSON
    name: String,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn uri_of(path: &str) -> Result<FsUri, String> {
    FsUri::from_json_str(path).map_err(|_| "This log's address is not valid on this phone. Please open it again.".to_string())
}

async fn picked(app: &AppHandle, uri: FsUri) -> Result<Picked, String> {
    let fs = app.android_fs_async();
    // Keep the permission after the app closes and after a restart.
    let _ = fs.picker().persist_uri_permission(&uri).await;
    let name = fs.get_name(&uri).await.unwrap_or_else(|_| "Beige Log".into());
    Ok(Picked { path: uri.to_json_string().map_err(err)?, name })
}

/// Opens the system picker for an existing log. Returns None if the user cancels.
#[tauri::command]
pub async fn android_pick_log(app: AppHandle) -> Result<Option<Picked>, String> {
    let fs = app.android_fs_async();
    match fs.picker().pick_file(None, &[], false).await.map_err(err)? {
        Some(uri) => Ok(Some(picked(&app, uri).await?)),
        None => Ok(None),
    }
}

/// Opens the system "save as" picker to create a new log. Returns None if the user cancels.
#[tauri::command]
pub async fn android_create_log(app: AppHandle) -> Result<Option<Picked>, String> {
    let fs = app.android_fs_async();
    match fs
        .picker()
        .save_file(None, "my-journal.beigelog", Some("application/octet-stream"), false)
        .await
        .map_err(err)?
    {
        Some(uri) => Ok(Some(picked(&app, uri).await?)),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn android_read_log(app: AppHandle, path: String) -> Result<String, String> {
    let uri = uri_of(&path)?;
    app.android_fs_async()
        .read_to_string(&uri)
        .await
        .map_err(|e| format!("Could not read the log: {}", e))
}

/// Saves the log. Before writing, the previous version is copied into the app's
/// own storage on the phone (one backup per log), and after writing the file is
/// read back to check that it arrived whole.
#[tauri::command]
pub async fn android_write_log(app: AppHandle, path: String, contents: String) -> Result<(), String> {
    let uri = uri_of(&path)?;
    let fs = app.android_fs_async();
    if let Ok(previous) = fs.read_to_string(&uri).await {
        if let Ok(dir) = app.path().app_data_dir() {
            let dir = dir.join("backups");
            if std::fs::create_dir_all(&dir).is_ok() {
                let key: String = uri.uri.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
                let key = &key[key.len().saturating_sub(80)..];
                let _ = std::fs::write(dir.join(format!("{}.beigelog.bak", key)), previous);
            }
        }
    }
    fs.write(&uri, contents.as_bytes()).await.map_err(|e| format!("Could not save the log: {}", e))?;
    match fs.read_to_string(&uri).await {
        Ok(back) if back == contents => Ok(()),
        Ok(_) => Err("The log was saved, but reading it back gave different text. Please save again.".into()),
        Err(_) => Ok(()), // some providers can't be read straight after writing; the write itself succeeded
    }
}

/// Lets go of the lasting permission for a log removed from the recent list.
#[tauri::command]
pub async fn android_forget_log(app: AppHandle, path: String) -> Result<(), String> {
    let uri = uri_of(&path)?;
    let _ = app.android_fs_async().picker().release_persisted_uri_permission(&uri).await;
    Ok(())
}

/// Saves an exported report wherever the user picks. Only .html and .doc names are offered.
#[tauri::command]
pub async fn android_save_report(app: AppHandle, name: String, contents: String) -> Result<bool, String> {
    let lower = name.to_ascii_lowercase();
    let mime = if lower.ends_with(".doc") {
        "application/msword"
    } else if lower.ends_with(".html") {
        "text/html"
    } else {
        return Err("Reports can only be saved as .html or .doc files.".into());
    };
    let fs = app.android_fs_async();
    match fs.picker().save_file(None, &name, Some(mime), false).await.map_err(err)? {
        Some(uri) => {
            fs.write(&uri, contents.as_bytes()).await.map_err(|e| format!("Could not save the report: {}", e))?;
            Ok(true)
        }
        None => Ok(false),
    }
}

// Daily reminders. Scheduled from Rust so that any error reaches the app instead of
// being lost, which the JavaScript notification call does not allow.

#[derive(serde::Deserialize)]
pub struct Reminder {
    id: i32,
    title: String,
    body: String,
    at_ms: i64, // when it fires, in milliseconds since 1970
}

fn notifications_allowed(app: &AppHandle) -> Result<bool, String> {
    use tauri::plugin::PermissionState;
    use tauri_plugin_notification::NotificationExt;
    let n = app.notification();
    let state = n.permission_state().map_err(err)?;
    if state == PermissionState::Granted {
        return Ok(true);
    }
    Ok(n.request_permission().map_err(err)? == PermissionState::Granted)
}

/// Cancels the given reminder ids and schedules the ones given, each once at its own time.
/// (The plugin's daily repeat can't be read by its Android side, so the app schedules the
/// coming weeks one day at a time and tops them up whenever it opens or saves.)
/// Returns false if the phone does not allow notifications for the app.
#[tauri::command]
pub async fn android_set_reminders(app: AppHandle, cancel: Vec<i32>, reminders: Vec<Reminder>) -> Result<bool, String> {
    use tauri_plugin_notification::{NotificationExt, Schedule};
    let _ = app.notification().cancel(cancel);
    if reminders.is_empty() {
        return Ok(true);
    }
    if !notifications_allowed(&app)? {
        return Ok(false);
    }
    for r in reminders {
        let date = time::OffsetDateTime::from_unix_timestamp(r.at_ms.div_euclid(1000)).map_err(err)?;
        app.notification()
            .builder()
            .id(r.id)
            .title(r.title)
            .body(r.body)
            .schedule(Schedule::At { date, repeating: false, allow_while_idle: true })
            .show()
            .map_err(|e| format!("Could not set the reminder: {}", e))?;
    }
    Ok(true)
}

/// Shows a notification straight away, to check that reminders can appear.
#[tauri::command]
pub async fn android_test_notification(app: AppHandle) -> Result<bool, String> {
    use tauri_plugin_notification::NotificationExt;
    if !notifications_allowed(&app)? {
        return Ok(false);
    }
    app.notification()
        .builder()
        .id(199)
        .title("The Beige Log")
        .body("Reminders work on this phone.")
        .show()
        .map_err(err)?;
    Ok(true)
}

#[derive(serde::Serialize)]
pub struct TimeUseFile {
    name: String,
    modified: u64, // milliseconds since 1970
    text: String,
}

/// Opens the system picker for one or more time use files (plain text, .md or .txt), for
/// example the day's file in the Drive folder, and returns their text. Phones can't hand a
/// Drive folder to an app, so the files themselves are picked.
#[tauri::command]
pub async fn android_pick_time_use_files(app: AppHandle) -> Result<Vec<TimeUseFile>, String> {
    let fs = app.android_fs_async();
    let uris = fs.picker().pick_files(None, &["text/*", "application/octet-stream"], false).await.map_err(err)?;
    let mut out = Vec::new();
    for uri in uris {
        let name = fs.get_name(&uri).await.unwrap_or_else(|_| "file.md".into());
        let lower = name.to_ascii_lowercase();
        if !(lower.ends_with(".md") || lower.ends_with(".txt")) {
            continue;
        }
        let Ok(text) = fs.read_to_string(&uri).await else { continue };
        let modified = fs
            .get_metadata(&uri)
            .await
            .ok()
            .and_then(|m| m.last_modified().duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        out.push(TimeUseFile { name, modified, text });
    }
    Ok(out)
}
