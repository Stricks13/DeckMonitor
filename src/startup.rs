use winreg::{enums::*, RegKey};
use std::io::ErrorKind;

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const NAME: &str = "TouchDeck.local.touchdeck.desktop";

fn command(path: &str) -> Result<String, String> {
    let value = format!("\"{path}\"");
    if value.encode_utf16().count() >= 260 {
        return Err("실행 파일 경로가 너무 깁니다.".into());
    }
    Ok(value)
}

fn read(key: &RegKey) -> std::io::Result<Option<String>> {
    match key.get_value(NAME) {
        Ok(value) => Ok(Some(value)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

#[tauri::command]
pub fn login_start(enabled: Option<bool>) -> Result<bool, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let value = command(exe.to_str().ok_or("실행 경로를 확인할 수 없습니다.")?)?;
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let run = || -> std::io::Result<bool> {
        let key = match enabled {
            Some(true) => user.create_subkey(RUN)?.0,
            _ => {
                let flags = KEY_QUERY_VALUE | if enabled.is_some() { KEY_SET_VALUE } else { 0 };
                match user.open_subkey_with_flags(RUN, flags) {
                    Err(e) if e.kind() == ErrorKind::NotFound => return Ok(false),
                    other => other?,
                }
            }
        };
        let active = read(&key)? == Some(value.clone());
        match enabled {
            Some(true) if !active => key.set_value(NAME, &value)?,
            Some(false) if active => key.delete_value(NAME)?,
            _ => return Ok(active),
        }
        Ok(read(&key)? == Some(value))
    };
    run().map_err(|e| e.to_string())
}

#[test]
fn quoted_path() {
    assert_eq!(command(r"C:\내 앱\TouchDeck.exe").unwrap(), r#""C:\내 앱\TouchDeck.exe""#);
    assert!(command(&"x".repeat(260)).is_err());
}
