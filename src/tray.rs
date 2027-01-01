// System tray (0.18.11): icon next to the Windows clock, click toggles
// the window, right-click menu for layouts/window mode/settings/quit.
// The app keeps running while hidden so global hotkeys, sensors and the
// future mobile-companion server stay alive in the background.
use std::sync::{OnceLock, atomic::{AtomicBool, AtomicU64, Ordering}};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};

pub struct TrayState {
    // Default ON: the user asked for tray residence, and the planned
    // mobile companion needs the PC side alive in the background.
    // Turning it off in settings restores taskbar minimize / real close.
    minimize_to_tray: AtomicBool,
    timer_item: OnceLock<MenuItem<tauri::Wry>>,
    timer_revision: AtomicU64,
}
impl Default for TrayState {
    fn default() -> Self {
        Self { minimize_to_tray: AtomicBool::new(true), timer_item: OnceLock::new(), timer_revision: AtomicU64::new(0) }
    }
}

fn prefs_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("tray.json"))
}
pub fn enabled(app: &AppHandle) -> bool {
    app.state::<TrayState>().minimize_to_tray.load(Ordering::Relaxed)
}
fn load(app: &AppHandle) {
    let on = prefs_file(app)
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| v.get("minimizeToTray").and_then(|b| b.as_bool()))
        .unwrap_or(true);
    app.state::<TrayState>()
        .minimize_to_tray
        .store(on, Ordering::Relaxed);
}

#[tauri::command]
pub fn tray_prefs_get(app: AppHandle) -> serde_json::Value {
    serde_json::json!({ "minimizeToTray": enabled(&app) })
}
#[tauri::command]
pub fn tray_prefs_set(app: AppHandle, minimize_to_tray: bool) -> Result<(),String> {
    let f=prefs_file(&app).ok_or("Tray configuration unavailable")?;
    if let Some(dir)=f.parent(){ std::fs::create_dir_all(dir).map_err(|e|e.to_string())?; }
    let tmp=f.with_extension("tmp");
    std::fs::write(&tmp,serde_json::json!({"minimizeToTray":minimize_to_tray}).to_string()).map_err(|e|e.to_string())?;
    std::fs::rename(&tmp,f).map_err(|e|e.to_string())?;
    app.state::<TrayState>().minimize_to_tray.store(minimize_to_tray,Ordering::Relaxed);
    Ok(())
}

pub fn show_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}
fn toggle_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let visible = w.is_visible().unwrap_or(false);
        let focused = w.is_focused().unwrap_or(false);
        let minimized = w.is_minimized().unwrap_or(false);
        if visible && focused && !minimized {
            let _ = w.hide();
        } else {
            show_window(app);
        }
    }
}

fn korean() -> bool {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetUserDefaultUILanguage() -> u16;
    }
    (unsafe { GetUserDefaultUILanguage() } & 0x03ff) == 0x12
}

pub fn show_timer_notice(app: &AppHandle) {
    show_window(app);
    let _ = app.emit("sleep-timer-exit", crate::companion::timer::status());
}

pub fn timer_changed(app: &AppHandle, snapshot: serde_json::Value) {
    // Never wait for the native menu from the thread that owns the deadline.
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let _ = handle.emit("sleep-timer", &snapshot);
        let state = handle.state::<TrayState>();
        let Some(item) = state.timer_item.get() else { return };
        let ko = korean();
        let remaining = snapshot["remainingMs"].as_u64();
        let text = if let Some(ms) = remaining {
            let secs = ms.div_ceil(1000);
            let label = match (ko, snapshot["action"] == "sleep") {
                (true, true) => "예약 절전 취소",
                (true, false) => "예약 종료 취소",
                (false, true) => "Cancel scheduled sleep",
                (false, false) => "Cancel scheduled shutdown",
            };
            format!("{} · {:02}:{:02}:{:02}", label, secs/3600, secs/60%60, secs%60)
        } else {
            if ko { "취침 타이머 꺼짐" } else { "Sleep timer off" }.to_string()
        };
        if item.set_text(text).is_ok() {
            state.timer_revision.store(snapshot["revision"].as_u64().unwrap_or(0), Ordering::Relaxed);
            let _ = item.set_enabled(remaining.is_some());
        }
    });
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    load(app);
    let ko = korean();
    let t = |k: &'static str, e: &'static str| if ko { k } else { e };
    let item = |id: &'static str, k: &'static str, e: &'static str| {
        MenuItem::with_id(app, id, t(k, e), true, None::<&str>)
    };
    let layouts = Submenu::with_items(
        app,
        t("레이아웃 전환", "Layout"),
        true,
        &[
            &item("layout:classic", "클래식", "Classic")?,
            &item("layout:g", "리빙 월페이퍼", "Living Wallpaper")?,
            &item("layout:h", "모드 전환", "Mode Switch")?,
            &item("layout:i", "공간 대시보드", "Spatial Dashboard")?,
            &item("layout:compact", "컴팩트 덱", "Compact Deck")?,
        ],
    )?;
    let timer = MenuItem::with_id(app, "cancel-timer", t("취침 타이머 꺼짐","Sleep timer off"), false, None::<&str>)?;
    let _ = app.state::<TrayState>().timer_item.set(timer.clone());
    let menu = Menu::with_items(
        app,
        &[
            &item("open", "열기", "Open")?,
            &layouts,
            &item("toggle-window", "전체화면 / 창모드", "Fullscreen / Windowed")?,
            &timer,
            &item("settings", "설정", "Settings")?,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", "종료", "Quit")?,
        ],
    )?;
    let mut builder = TrayIconBuilder::with_id("deckmonitor-tray")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("DeckMonitor")
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "open" => show_window(app),
                "quit" => crate::request_quit(app),
                "cancel-timer" => {
                    let rev = app.state::<TrayState>().timer_revision.load(Ordering::Relaxed);
                    if !crate::companion::timer::cancel(rev) { show_window(app); }
                },
                _ => {
                    show_window(app);
                    let _ = app.emit("tray-action", id.to_string());
                }
            }
        })
        .on_tray_icon_event(|tray, event| {
            let app = tray.app_handle();
            match event {
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } => toggle_window(app),
                TrayIconEvent::DoubleClick {
                    button: MouseButton::Left,
                    ..
                } => show_window(app),
                _ => {}
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}
