// OBS connection settings (0.19.0). The WebSocket password is stored
// DPAPI-encrypted (current Windows user) in obs.json, never in plain
// text and never in exported backups/diagnostics.
use base64::{engine::general_purpose::STANDARD, Engine};
use tauri::Manager;
use windows::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPT_INTEGER_BLOB,
};

fn file(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("obs.json"))
}
fn read(app: &tauri::AppHandle) -> serde_json::Value {
    file(app)
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}
fn protect(plain: &[u8]) -> Result<String, String> {
    unsafe {
        let input = CRYPT_INTEGER_BLOB {
            cbData: plain.len() as u32,
            pbData: plain.as_ptr() as *mut u8,
        };
        let mut out = CRYPT_INTEGER_BLOB::default();
        CryptProtectData(&input, None, None, None, None, 0, &mut out)
            .map_err(|e| e.to_string())?;
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        windows::Win32::System::Com::CoTaskMemFree(Some(out.pbData as *const _));
        Ok(STANDARD.encode(bytes))
    }
}
fn unprotect(encoded: &str) -> Result<String, String> {
    let raw = STANDARD.decode(encoded).map_err(|e| e.to_string())?;
    unsafe {
        let input = CRYPT_INTEGER_BLOB {
            cbData: raw.len() as u32,
            pbData: raw.as_ptr() as *mut u8,
        };
        let mut out = CRYPT_INTEGER_BLOB::default();
        CryptUnprotectData(&input, None, None, None, None, 0, &mut out)
            .map_err(|e| e.to_string())?;
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        windows::Win32::System::Com::CoTaskMemFree(Some(out.pbData as *const _));
        String::from_utf8(bytes).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn obs_config_get(app: tauri::AppHandle) -> serde_json::Value {
    let data = read(&app);
    serde_json::json!({
        "url": data.get("url").and_then(|v| v.as_str()).unwrap_or("ws://127.0.0.1:4455"),
        "hasPassword": data.get("passwordProtected")
            .and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false)
    })
}
#[tauri::command]
pub fn obs_config_set(
    app: tauri::AppHandle,
    url: String,
    password: Option<String>,
) -> Result<(), String> {
    let mut data = read(&app);
    data["url"] = serde_json::json!(url.trim());
    if let Some(pw) = password {
        data["passwordProtected"] =
            serde_json::json!(if pw.is_empty() { String::new() } else { protect(pw.as_bytes())? });
    }
    let f = file(&app).ok_or("설정 폴더를 찾을 수 없습니다")?;
    if let Some(dir) = f.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    std::fs::write(f, data.to_string()).map_err(|e| e.to_string())
}
/// Only for the local OBS auth handshake in the webview.
#[tauri::command]
pub fn obs_password_get(app: tauri::AppHandle) -> String {
    read(&app)
        .get("passwordProtected")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .and_then(|s| unprotect(s).ok())
        .unwrap_or_default()
}
