
// src-tauri/src/targets.rs

use std::{fs, path::PathBuf};
use serde_json::json;
use tauri::Manager;

/// 저장 경로: <app_config_dir>/targets/<uuid>.txt
fn targets_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("설정 폴더를 찾지 못했습니다: {e}"))?
        .join("targets");
    fs::create_dir_all(&dir).map_err(|e| format!("대상 디렉터리 생성 실패: {e}"))?;
    Ok(dir)
}

fn sanitize_key(key: &str) -> Result<uuid::Uuid, String> {
    uuid::Uuid::parse_str(key)
        .map_err(|_| "잘못된 대상 식별자(Key)입니다.".to_string())
}

/// 파일 선택 후 UUID 키로 저장, JSON 메타데이터 반환.
#[tauri::command]
pub async fn choose_target(
    app: tauri::AppHandle,
    window:tauri::WebviewWindow,
    program: bool,
) -> Result<Option<serde_json::Value>, String> {
    let mut dialog = rfd::AsyncFileDialog::new().set_parent(&window).set_title(if program{"프로그램 연결"}else{"파일 연결"});

    if program {
        dialog = dialog.add_filter("프로그램", &["exe", "lnk"]);
    }

    let Some(handle)=dialog.pick_file().await else{return Ok(None)};
    let abs=handle.path().to_path_buf();
    validate(&abs)?;
    if program && !matches!(abs.extension().unwrap_or_default().to_string_lossy().to_lowercase().as_str(),"exe"|"lnk"){
        return Err("실행 파일 또는 바로가기를 선택하세요.".into())
    }
    let uuid=uuid::Uuid::new_v4();
    app.state::<Pending>().0.lock().unwrap().insert(uuid,abs.clone());
    let label = abs
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("알 수 없음")
        .to_string();

    let icon = crate::shell_icon::extract(&abs).unwrap_or_default();

    Ok(Some(json!({
        "key":   uuid.to_string(),
        "label": label,
        "icon":  icon,
    })))
}

/// UUID로 저장된 경로를 조회하여 ShellExecuteW로 실행.
#[tauri::command]
pub fn launch_target(app: tauri::AppHandle, key: String) -> Result<(), String> {
    // ── UUID 검증 (디렉터리 트래버설 방지) ──
    let uuid = sanitize_key(&key)?;

    // ── 저장된 경로 읽기 ──
    let file_path = targets_dir(&app)?.join(format!("{uuid}.txt"));
    let raw = fs::read_to_string(&file_path)
        .map_err(|_| format!("대상을 찾을 수 없습니다: {key}"))?;

    // ── 경로 재검증 ──
    let abs=PathBuf::from(raw);
    validate(&abs)?;
    // ── ShellExecuteW (cmd 미경유, 임의 인자 없음) ──
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            hwnd: *mut std::ffi::c_void,
            lpOperation: *const u16,
            lpFile: *const u16,
            lpParameters: *const u16,
            lpDirectory: *const u16,
            nShowCmd: i32,
        ) -> isize;
    }

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    let file_w = wide(&abs.to_string_lossy());
    let op_w = wide("open");
    let dir_w = wide(
        abs.parent()
            .and_then(|p| p.to_str())
            .unwrap_or(""),
    );

    const SW_SHOWNORMAL: i32 = 1;
    let ret = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            op_w.as_ptr(),
            file_w.as_ptr(),
            std::ptr::null(),
            dir_w.as_ptr(),
            SW_SHOWNORMAL,
        )
    };

    if ret <= 32 {
        return Err(format!(
            "실행 실패 (코드 {ret}). 권한 또는 파일 존재 여부를 확인하세요."
        ));
    }

    Ok(())
}

// ──────────────────────── 단위 테스트 ────────────────────────


fn validate(path:&std::path::Path)->Result<(),String>{
 use std::path::{Component,Prefix};
 if !path.is_absolute()||!matches!(path.components().next(),Some(Component::Prefix(p)) if matches!(p.kind(),Prefix::Disk(_)))||!path.is_file(){
   return Err("파일을 찾을 수 없습니다. 버튼 편집에서 다시 연결하세요.".into());
 }
 Ok(())
}
#[derive(Default)]
pub struct Pending(std::sync::Mutex<std::collections::HashMap<uuid::Uuid,PathBuf>>);
#[tauri::command]
pub fn save_targets(app:tauri::AppHandle,keys:Vec<String>)->Result<(),String>{
 let pending=app.state::<Pending>();
 let mut values=pending.0.lock().unwrap();
 let mut batch=Vec::new();
 for key in keys {
    let id=sanitize_key(&key)?;
    if let Some(path)=values.get(&id){
      validate(path)?;
      batch.push((id,path.clone()));
    }
 }
 for (id,path) in batch{
   let file=targets_dir(&app)?.join(format!("{id}.txt"));
   fs::write(file,path.to_string_lossy().as_bytes()).map_err(|e|e.to_string())?;
 }
 values.clear();
 Ok(())
}
#[test]fn allowed_paths(){
 assert!(sanitize_key("../test").is_err());
 assert!(sanitize_key(&uuid::Uuid::new_v4().to_string()).is_ok());
 assert!(validate(&std::env::current_exe().unwrap()).is_ok());
 assert!(validate(std::path::Path::new("relative.exe")).is_err());
}
