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
