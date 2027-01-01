use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedMediaItem {
    pub local_identifier: String,
    pub file_path: String,
    pub file_name: String,
    pub creation_date: f64,
    pub media_type: String,
    #[serde(default)]
    pub file_size: u64,
}

#[cfg(target_os = "ios")]
mod native {
    use std::ffi::{c_char, c_void, CStr, CString};
    use tokio::sync::oneshot;
    type ScanCb = extern "C" fn(*const c_char, *mut c_void);
    type DelCb = extern "C" fn(i32, *mut c_void);
    extern "C" {
        fn teledrive_ios_set_keep_screen_on(enabled: i32);
        fn teledrive_ios_scan_new_media(
            uploaded_json: *const c_char, include_videos: i32,
            max_video_mb: f64, limit: i32, cb: ScanCb, ctx: *mut c_void);
        fn teledrive_ios_delete_assets(ids_json: *const c_char, cb: DelCb, ctx: *mut c_void);
        fn teledrive_ios_remove_temp_file(path: *const c_char);
        fn teledrive_ios_photo_authorization(request: i32, cb: ScanCb, ctx: *mut c_void);
        fn teledrive_ios_open_app_settings();
    }
    extern "C" fn on_scan(ptr: *const c_char, ctx: *mut c_void) {
        if ctx.is_null() { return; }
        let tx = unsafe { Box::from_raw(ctx as *mut oneshot::Sender<String>) };
        let s = if ptr.is_null() { "[]".into() }
            else { unsafe { CStr::from_ptr(ptr) }.to_string_lossy().into_owned() };
        let _ = tx.send(s);
    }
    extern "C" fn on_delete(ok: i32, ctx: *mut c_void) {
        if ctx.is_null() { return; }
        let tx = unsafe { Box::from_raw(ctx as *mut oneshot::Sender<bool>) };
        let _ = tx.send(ok != 0);
    }
    pub fn keep_on(enabled: bool) { unsafe { teledrive_ios_set_keep_screen_on(enabled as i32) } }
    pub async fn scan(uploaded: Vec<String>, videos: bool, max_mb: f64, limit: i32) -> String {
        let json = serde_json::to_string(&uploaded).unwrap_or_else(|_| "[]".into());
        let c = CString::new(json).unwrap_or_default();
        let (tx, rx) = oneshot::channel::<String>();
        unsafe { teledrive_ios_scan_new_media(c.as_ptr(), videos as i32, max_mb, limit,
                                              on_scan, Box::into_raw(Box::new(tx)) as *mut c_void) };
        rx.await.unwrap_or_else(|_| "[]".into())
    }
    pub async fn delete(ids: Vec<String>) -> bool {
        let json = serde_json::to_string(&ids).unwrap_or_else(|_| "[]".into());
        let c = CString::new(json).unwrap_or_default();
        let (tx, rx) = oneshot::channel::<bool>();
        unsafe { teledrive_ios_delete_assets(c.as_ptr(), on_delete,
                                             Box::into_raw(Box::new(tx)) as *mut c_void) };
        rx.await.unwrap_or(false)
    }
    pub async fn authorization(request: bool) -> String {
        let (tx, rx) = oneshot::channel::<String>();
        unsafe { teledrive_ios_photo_authorization(request as i32, on_scan,
                     Box::into_raw(Box::new(tx)) as *mut c_void) };
        rx.await.unwrap_or_else(|_| "notDetermined".into())
    }
    pub fn open_settings() { unsafe { teledrive_ios_open_app_settings() } }
    pub fn remove_temp(path: String) {
        if let Ok(c) = CString::new(path) { unsafe { teledrive_ios_remove_temp_file(c.as_ptr()) } }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    #[serde(default)] pub status: String,
    #[serde(default)] pub total: u64,
    #[serde(default)] pub items: Vec<ScannedMediaItem>,
}

#[tauri::command]
pub fn ios_set_keep_screen_on(enabled: bool) {
    #[cfg(target_os = "ios")] native::keep_on(enabled);
    #[cfg(not(target_os = "ios"))] let _ = enabled;
}

#[tauri::command]
pub async fn ios_scan_new_media(uploaded_ids: Vec<String>, include_videos: bool,
                                max_video_size_mb: f64, limit: i32)
    -> Result<ScanResult, String> {
    #[cfg(target_os = "ios")] {
        let json = native::scan(uploaded_ids, include_videos, max_video_size_mb, limit).await;
        return Ok(serde_json::from_str(&json).unwrap_or_default());
    }
    #[cfg(not(target_os = "ios"))] { let _ = (uploaded_ids, include_videos, max_video_size_mb, limit);
        Ok(ScanResult { status: "unsupported".into(), total: 0, items: vec![] }) }
}

#[tauri::command]
pub async fn ios_photo_authorization(request: bool) -> Result<String, String> {
    #[cfg(target_os = "ios")] return Ok(native::authorization(request).await);
    #[cfg(not(target_os = "ios"))] { let _ = request; Ok("unsupported".into()) }
}

#[tauri::command]
pub fn ios_open_app_settings() {
    #[cfg(target_os = "ios")] native::open_settings();
}

#[tauri::command]
pub async fn ios_delete_backed_up_assets(asset_ids: Vec<String>) -> Result<bool, String> {
    #[cfg(target_os = "ios")] return Ok(native::delete(asset_ids).await);
    #[cfg(not(target_os = "ios"))] { let _ = asset_ids; Ok(false) }
}

/// Only files the native scanner wrote may be read/deleted through these
/// commands: canonical path must sit directly in `<temp>/teledrive_sync/`.
/// (plugin-fs readFile cannot express the iOS app-container tmp path in its
/// capability scope — device error "forbidden path ... not allowed on scope
/// for allow-read-file" — so bytes come back via a native command instead.)
fn guarded_temp_file(path: &str) -> Result<std::path::PathBuf, String> {
    let canon = std::fs::canonicalize(path)
        .map_err(|e| format!("temp file not found: {e}"))?;
    let sync_dir = std::env::temp_dir().join("teledrive_sync");
    let sync_canon = std::fs::canonicalize(&sync_dir)
        .map_err(|e| format!("teledrive_sync dir missing: {e}"))?;
    if canon.parent() != Some(sync_canon.as_path()) || !canon.is_file() {
        return Err("path outside teledrive_sync temp dir".into());
    }
    Ok(canon)
}

#[tauri::command]
pub async fn ios_read_temp_file(path: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let file = guarded_temp_file(&path)?;
        let len = std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0);
        const MAX: u64 = 512 * 1024 * 1024;
        if len > MAX { return Err(format!("temp file too large: {len} bytes")); }
        let bytes = std::fs::read(&file).map_err(|e| format!("read temp file: {e}"))?;
        Ok(tauri::ipc::Response::new(bytes))
    }).await.map_err(|e| format!("read temp file task: {e}"))?
}

#[tauri::command]
pub fn ios_cleanup_temp_file(path: String) {
    if let Ok(file) = guarded_temp_file(&path) {
        let _ = std::fs::remove_file(file);
    }
}
