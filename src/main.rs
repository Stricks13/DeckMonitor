#![windows_subsystem="windows"]
mod update_core;mod updates;
mod firewall;mod firewall_rule;
mod feedback;
mod engine_load;
mod audio;mod gpu;mod telemetry;mod collector;mod thermal;
mod cursor;
mod actions;mod shell_icon;mod targets;mod usage;
mod wall;mod startup;mod hotkeys;mod tray;mod obs;mod companion;mod dock;
use tauri::{Manager,WebviewWindow};
#[tauri::command]
fn act(id:String)->Result<(),String>{actions::run(&id)}
#[tauri::command]
fn quit(app:tauri::AppHandle){request_quit(&app)}
fn request_quit(app:&tauri::AppHandle){
    if companion::timer::prepare_exit(){app.exit(0)}
    else {tray::show_timer_notice(app)}
}
#[tauri::command]
fn sleep_timer_status() -> serde_json::Value {companion::timer::status()}
#[tauri::command]
fn sleep_timer_cancel(revision:u64) -> bool {companion::timer::cancel(revision)}
#[tauri::command]
fn screen(window:WebviewWindow)->tauri::Result<()> {place(&window,true)}
fn place(w:&WebviewWindow,cycle:bool)->tauri::Result<()>{
 let screens=w.available_monitors()?;
 let primary=w.primary_monitor()?.map(|m|*m.position());
 let cur=w.current_monitor()?.map(|m|*m.position());
 let index=if cycle{(screens.iter().position(|m|Some(*m.position())==cur).unwrap_or(0)+1)%screens.len().max(1)}
 else{screens.iter().position(|m|Some(*m.position())!=primary&&m.size().width*10==m.size().height*16).or_else(||screens.iter().position(|m|Some(*m.position())!=primary)).unwrap_or(0)};
 if let Some(m)=screens.get(index){
   w.set_fullscreen(false)?;
   w.set_position(*m.position())?;
   w.set_size(*m.size())?;
   w.set_fullscreen(true)?;
 }
 Ok(())
}

// ── Window mode (0.18.0) ────────────────────────────────────────────────
// The original forced fullscreen on a secondary monitor. Windowed mode is
// now a saved preference: frameless window with in-UI drag/resize handles,
// size+position persisted to <app_config_dir>/window.json and restored on
// launch. Fullscreen keeps the original place() behaviour.
fn window_file(app:&tauri::AppHandle)->Option<std::path::PathBuf>{
 app.path().app_config_dir().ok().map(|d|d.join("window.json"))
}
fn window_saved(app:&tauri::AppHandle)->serde_json::Value{
 window_file(app).and_then(|f|std::fs::read_to_string(f).ok())
  .and_then(|raw|serde_json::from_str(&raw).ok())
  .unwrap_or_else(||serde_json::json!({}))
}
fn window_persist(app:&tauri::AppHandle,w:&WebviewWindow){
 let fullscreen=w.is_fullscreen().unwrap_or(true);
 let mut data=window_saved(app);
 data["mode"]=serde_json::json!(if fullscreen{"fullscreen"}else{"windowed"});
 if !fullscreen{
  if let (Ok(size),Ok(pos))=(w.outer_size(),w.outer_position()){
   data["width"]=serde_json::json!(size.width.max(480));
   data["height"]=serde_json::json!(size.height.max(420));
   data["x"]=serde_json::json!(pos.x);
   data["y"]=serde_json::json!(pos.y);
  }
 }
 if let Some(f)=window_file(app){
  if let Some(dir)=f.parent(){let _=std::fs::create_dir_all(dir);}
  let _=std::fs::write(f,data.to_string());
 }
}
fn window_apply(app:&tauri::AppHandle,w:&WebviewWindow,windowed:bool)->tauri::Result<()>{
 w.set_resizable(true)?;
 w.set_min_size(Some(tauri::Size::Logical(tauri::LogicalSize{width:480.0,height:420.0})))?;
 if windowed{
  let data=window_saved(app);
  let num=|k:&str|data.get(k).and_then(|v|v.as_i64());
  w.set_fullscreen(false)?;
  let width=num("width").unwrap_or(1280).clamp(480,7680) as u32;
  let height=num("height").unwrap_or(800).clamp(420,4320) as u32;
  w.set_size(tauri::Size::Physical(tauri::PhysicalSize{width,height}))?;
  if let (Some(x),Some(y))=(num("x"),num("y")){
   w.set_position(tauri::Position::Physical(tauri::PhysicalPosition{x:x as i32,y:y as i32}))?;
  }else{
   w.center()?;
  }
 }else{
  place(w,false)?;
 }
 window_persist(app,w);
 Ok(())
}
#[tauri::command]
fn window_toggle(app:tauri::AppHandle,window:WebviewWindow)->Result<serde_json::Value,String>{
 let windowed=window.is_fullscreen().map_err(|e|e.to_string())?;
 window_apply(&app,&window,windowed).map_err(|e|e.to_string())?;
 window_state(window)
}
#[tauri::command]
fn window_state(window:WebviewWindow)->Result<serde_json::Value,String>{
 let size=window.outer_size().map_err(|e|e.to_string())?;
 let pos=window.outer_position().map_err(|e|e.to_string())?;
 Ok(serde_json::json!({"fullscreen":window.is_fullscreen().unwrap_or(true),
  "width":size.width,"height":size.height,"x":pos.x,"y":pos.y,
  "scale":window.scale_factor().unwrap_or(1.0)}))
}
#[tauri::command]
fn window_save(app:tauri::AppHandle,window:WebviewWindow){
 if !window.is_fullscreen().unwrap_or(true){window_persist(&app,&window);}
}
#[tauri::command]
fn window_always_on_top(window:WebviewWindow,enabled:bool)->Result<(),String>{
 // Fullscreen never stays topmost; the UI re-applies on windowed return.
 let on=enabled && !window.is_fullscreen().unwrap_or(true);
 window.set_always_on_top(on).map_err(|e|e.to_string())
}
#[tauri::command]
fn window_minimize(app:tauri::AppHandle,window:WebviewWindow)->Result<(),String>{
 // Tray residence (default on): minimize hides to the system tray so
 // hotkeys/sensors keep running; off restores taskbar minimize.
 if tray::enabled(&app){window.hide()}else{window.minimize()}
  .map_err(|e|e.to_string())
}
#[tauri::command]
fn window_drag(window:WebviewWindow)->Result<(),String>{
 window.start_dragging().map_err(|e|e.to_string())
}
#[tauri::command]
fn window_resize_to(window:WebviewWindow,width:f64,height:f64,x:Option<f64>,y:Option<f64>)->Result<(),String>{
 if window.is_fullscreen().unwrap_or(true){return Ok(())}
 window.set_size(tauri::Size::Logical(tauri::LogicalSize{
  width:width.clamp(480.0,7680.0),height:height.clamp(420.0,4320.0)}))
  .map_err(|e|e.to_string())?;
 if let (Some(x),Some(y))=(x,y){
  window.set_position(tauri::Position::Logical(tauri::LogicalPosition{x,y}))
   .map_err(|e|e.to_string())?;
 }
 Ok(())
}
#[tauri::command]
async fn music()->Option<serde_json::Value>{
 use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as Media;
 let m=Media::RequestAsync().ok()?.await.ok()?;
 let s=m.GetCurrentSession().ok()?;
 let p=s.TryGetMediaPropertiesAsync().ok()?.await.ok()?;
 let t=p.Title().ok()?.to_string();
 if t.is_empty(){return None}
 let playing=s.GetPlaybackInfo().ok()?.PlaybackStatus().ok()?==windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
 Some(serde_json::json!({"title":t,"playing":playing}))

}
#[tauri::command]
fn verified(app:tauri::AppHandle,ok:bool,media:String){
 if std::env::args().any(|a|a=="--smoke"){let ok=ok && match std::env::args().nth(2).as_deref(){Some("gif")=>media=="IMG",Some("webm")=>media=="VIDEO",_=>true};println!("UI {ok} {media}");app.exit(if ok{0}else{1})}
}

// ── Companion Server hooks (0.19.1) ─────────────────────────────────────
static APP_HANDLE: std::sync::OnceLock<tauri::AppHandle> = std::sync::OnceLock::new();
fn companion_hooks() -> companion::Hooks {
    companion::Hooks {
        timer_changed: |snapshot| {
            if let Some(app)=APP_HANDLE.get(){tray::timer_changed(app,snapshot)}
        },
        power: dock::power, foreground: dock::foreground, execute: |action| {
            if let Some(key) = action["targetKey"].as_str() {
                let app = APP_HANDLE.get().ok_or("앱이 아직 준비되지 않았어요")?;
                return targets::launch_target(app.clone(), key.to_string());
            }
            match action["action"].as_str() {
                Some(id) => actions::run(id),
                None => Err("실행할 동작이 없는 버튼이에요".into()),
            }
        },
        audio_snapshot: || {
            let list = tauri::async_runtime::block_on(audio::audio_list()).unwrap_or_default();
            let master = tauri::async_runtime::block_on(audio::audio_master(None, None)).unwrap_or_default();
            serde_json::json!({
                "master": master["level"].as_f64().unwrap_or(0.0) / 100.0,
                "muted": master["muted"].as_bool().unwrap_or(false),
                "apps": list["sessions"].as_array().cloned().unwrap_or_default().iter().map(|a| serde_json::json!({
                    "sessionId": a["id"], "name": a["name"],
                    "level": a["level"].as_f64().unwrap_or(0.0) / 100.0, "muted": a["muted"]})).collect::<Vec<_>>(),
                "outputs": list["devices"].as_array().cloned().unwrap_or_default().iter().map(|d| serde_json::json!({
                    "deviceId": d["id"], "name": d["name"], "active": d["active"]})).collect::<Vec<_>>()})
        },
        audio_master_set: |level, muted| {
            let v = tauri::async_runtime::block_on(audio::audio_master(level, muted))?;
            Ok(serde_json::json!({"master": v["level"].as_f64().unwrap_or(0.0) / 100.0, "muted": v["muted"]}))
        },
        audio_app_set: |id, level| tauri::async_runtime::block_on(audio::audio_set(id.to_string(), Some(level), None)),
        audio_output_set: |id| tauri::async_runtime::block_on(audio::audio_output(id.to_string())),
        media_snapshot: || {
            let m = tauri::async_runtime::block_on(music());
            match m { Some(v) => serde_json::json!({"playing": v["playing"], "title": v["title"], "artist": ""}),
                      None => serde_json::json!({"playing": false, "title": "", "artist": ""}) }
        },
        media_control: |id| actions::run(id),
        sensors: || {
            let u = usage::usage().unwrap_or_default();
            let g = tauri::async_runtime::block_on(gpu::gpu_usage());
            serde_json::json!({
                "network":telemetry::network(),"battery":dock::battery(),"cpu": {"usage": u["cpu"]}, "ram": {"usage": u["ram"]},
                "gpu": {"usage": g["gpu"], "tempC": g["gputemp"]}})
        },
    }
}
#[tauri::command]
fn companion_status() -> serde_json::Value { companion::status() }
#[tauri::command]
fn companion_set_enabled(enabled: bool, port: Option<u16>, legacy:Option<bool>) -> serde_json::Value {
    companion::set_enabled(enabled, port, legacy.unwrap_or(false))
}
#[tauri::command]
fn companion_pairing() -> Result<serde_json::Value, String> { companion::pairing_start() }
#[tauri::command]
fn companion_permissions(id:String,power:bool,foreground:bool) { companion::permissions(&id,power,foreground) }
#[tauri::command]
fn companion_revoke(id: String) -> serde_json::Value { companion::device_revoke(&id) }
#[tauri::command]
fn companion_publish(deck: serde_json::Value, theme: serde_json::Value,
                     actions: std::collections::HashMap<String, serde_json::Value>) {
    companion::publish(deck, theme, actions)
}
fn main(){
 updates::wait_for_previous();
 #[link(name="kernel32")]
 extern "system" { fn GetUserDefaultUILanguage() -> u16; }
 // No arguments or pointers. Mask out the sublanguage bits of the Windows LANGID.
 let korean = unsafe { GetUserDefaultUILanguage() } & 0x03ff == 0x12;
 let locale = tauri::plugin::Builder::<tauri::Wry>::new("deck-language")
   .js_init_script(if korean { "window.deckWindowsLanguage='ko';" } else { "window.deckWindowsLanguage='en';" })
   .build();
 tauri::Builder::default().plugin(locale).manage(cursor::Guard::new()).manage(hotkeys::Hotkeys::default()).manage(targets::Pending::default()).manage(tray::TrayState::default()).setup(|app|{
 let w=app.get_webview_window("main").unwrap();
 let _=APP_HANDLE.set(app.handle().clone());
 if let Ok(dir)=app.path().app_config_dir(){
   companion::init(dir, std::env::var("COMPUTERNAME").unwrap_or_default(), companion_hooks());
 }
 if std::env::args().any(|a|a=="--smoke"){
  for m in w.available_monitors()?{println!("{} x {}",m.size().width,m.size().height);}
  let h=app.handle().clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_secs(15));h.exit(2);});
 }else{ tray::build(app.handle())?; if window_saved(app.handle()).get("mode").and_then(|v|v.as_str())==Some("windowed"){window_apply(app.handle(),&w,true)?;w.show()?;}else{place(&w,false)?;w.show()?;} }
 Ok(())
 }).on_window_event(|window,event|{
  // Close (Alt+F4 / taskbar) hides to tray when tray residence is on;
  // real exit stays in the tray menu and settings.
  if let tauri::WindowEvent::CloseRequested{api,..}=event{
   let app=window.app_handle();
   if tray::enabled(app){api.prevent_close();let _=window.hide();}
   else if !companion::timer::prepare_exit(){api.prevent_close();tray::show_timer_notice(app);}
  }
 }).invoke_handler(tauri::generate_handler![firewall::companion_firewall,feedback::compose_feedback,updates::update_request,audio::audio_list,audio::audio_set,audio::audio_output,audio::audio_master,window_toggle,window_state,window_always_on_top,hotkeys::hotkeys_set,window_save,window_minimize,tray::tray_prefs_get,tray::tray_prefs_set,obs::obs_config_get,obs::obs_config_set,obs::obs_password_get,window_drag,window_resize_to,telemetry::extended,startup::login_start,gpu::gpu_usage,usage::usage,targets::choose_target,targets::launch_target,targets::save_targets,cursor::touch_cursor,cursor::cursor_enabled,act,quit,screen,music,verified,wall::background,wall::pick_background,wall::reset_background,sleep_timer_status,sleep_timer_cancel,companion_status,companion_set_enabled,companion_pairing,companion_revoke,companion_permissions,companion_publish]).run(tauri::generate_context!()).expect("DeckMonitor");
}
