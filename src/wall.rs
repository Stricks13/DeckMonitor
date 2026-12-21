
use std::fs;
use tauri::Manager;

fn wall_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join("wall.txt"))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pick_background(app: tauri::AppHandle) -> Result<(), String> {
    let file = rfd::AsyncFileDialog::new()
        .add_filter(
            "Media & Images",
            &["mp4", "webm", "gif", "png", "jpg", "jpeg", "webp"],
        )
        .pick_file()
        .await;
    let path = file.ok_or("No file selected")?.path().to_path_buf();
    if !valid(&path) || !path.is_file() {
        return Err("Invalid file".into());
    }
    let wp = wall_path(&app)?;
    fs::create_dir_all(wp.parent().unwrap()).map_err(|e|e.to_string())?;
    fs::write(wp, path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn background(app: tauri::AppHandle) -> Result<Option<String>, String> {
    if std::env::args().any(|v|v=="--smoke"){
        for ext in ["webm","gif"]{
            if std::env::args().any(|v|v==ext){
                let f=std::env::current_dir().unwrap().join(format!("docs/test.{ext}"));
                app.asset_protocol_scope().allow_file(&f).map_err(|e|e.to_string())?;
                return Ok(Some(f.to_string_lossy().into_owned()));
            }
        }
        return Ok(None);
    }
    let wp = wall_path(&app)?;
    if !wp.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&wp).map_err(|e| e.to_string())?;
    let p = std::path::Path::new(raw.trim());
    if p.is_file() && valid(p) {
        app.asset_protocol_scope().allow_file(p).map_err(|e|e.to_string())?;
        Ok(Some(p.to_string_lossy().into_owned()))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn reset_background(app: tauri::AppHandle) -> Result<(), String> {
    let wp = wall_path(&app)?;
    if wp.exists() {
        fs::remove_file(wp).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn valid(p:&std::path::Path)->bool{
 p.is_absolute() && matches!(p.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase().as_str(),"gif"|"webm"|"mp4"|"png"|"jpg"|"jpeg"|"webp")
}
#[test]fn extensions(){assert!(valid(std::path::Path::new("C:/clip.MP4")));assert!(!valid(std::path::Path::new("C:/bad.exe")));}
