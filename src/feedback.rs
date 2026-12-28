use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};

#[tauri::command]
pub fn compose_feedback(index: usize, korean: bool) -> Result<(), String> {
    let topics = if korean {
        ["오류 제보", "기능 제안", "일반 문의"]
    } else {
        ["Bug report", "Feature request", "General inquiry"]
    };
    let topic = topics.get(index).ok_or("Invalid topic")?;
    let build = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion")
        .and_then(|key| key.get_value::<String, _>("CurrentBuildNumber"))
        .ok()
        .filter(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()))
        .map(|s| format!(" build {s}"))
        .unwrap_or_default();
    let body = format!("DeckMonitor {} / Windows{build}\r\n\r\n", env!("CARGO_PKG_VERSION"));
    let mut uri = tauri::Url::parse("mailto:stricks13@gmail.com").map_err(|e| e.to_string())?;
    uri.query_pairs_mut()
        .append_pair("subject", &format!("[DeckMonitor][{topic}]"))
        .append_pair("body", &body);
    open::that(uri.as_str().replace('+', "%20")).map_err(|e| e.to_string())
}
