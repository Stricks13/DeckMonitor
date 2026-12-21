#![windows_subsystem="windows"]
mod engine_load;
mod audio;mod gpu;mod telemetry;mod collector;mod thermal;
mod cursor;
mod actions;mod shell_icon;mod targets;mod usage;
mod wall;mod startup;
use tauri::{Manager,WebviewWindow};
#[tauri::command]
fn act(id:String)->Result<(),String>{actions::run(&id)}
#[tauri::command]
fn quit(app:tauri::AppHandle){app.exit(0)}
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
fn main(){
 #[link(name="kernel32")]
 extern "system" { fn GetUserDefaultUILanguage() -> u16; }
 // No arguments or pointers. Mask out the sublanguage bits of the Windows LANGID.
 let korean = unsafe { GetUserDefaultUILanguage() } & 0x03ff == 0x12;
 let locale = tauri::plugin::Builder::<tauri::Wry>::new("deck-language")
   .js_init_script(if korean { "window.deckWindowsLanguage='ko';" } else { "window.deckWindowsLanguage='en';" })
   .build();
 tauri::Builder::default().plugin(locale).manage(cursor::Guard::new()).manage(targets::Pending::default()).setup(|app|{
 let w=app.get_webview_window("main").unwrap();
 if std::env::args().any(|a|a=="--smoke"){
  for m in w.available_monitors()?{println!("{} x {}",m.size().width,m.size().height);}
  let h=app.handle().clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_secs(15));h.exit(2);});
 }else{place(&w,false)?;w.show()?;}
 Ok(())
 }).invoke_handler(tauri::generate_handler![audio::audio_list,audio::audio_set,audio::audio_output,telemetry::extended,startup::login_start,gpu::gpu_usage,usage::usage,targets::choose_target,targets::launch_target,targets::save_targets,cursor::touch_cursor,cursor::cursor_enabled,act,quit,screen,music,verified,wall::background,wall::pick_background,wall::reset_background]).run(tauri::generate_context!()).expect("DeckMonitor");
}
