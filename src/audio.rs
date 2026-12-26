use windows::core::{Interface,GUID,PCWSTR,PWSTR,HRESULT,Result};
use windows::Win32::{Media::Audio::*,System::{Com::*,Threading::*},Foundation::{CloseHandle,PROPERTYKEY}};
use serde_json::{json,Value};

fn com<T>(f:impl FnOnce(IMMDeviceEnumerator)->Result<T>)->Result<T>{
 unsafe{
  CoInitializeEx(None,COINIT_MULTITHREADED).ok()?;
  struct Guard;
  impl Drop for Guard{fn drop(&mut self){unsafe{CoUninitialize()}}}
  let _guard=Guard;
  f(CoCreateInstance(&MMDeviceEnumerator,None,CLSCTX_ALL)?)
 }
}
unsafe fn take(p:PWSTR)->String{
 if p.is_null(){return String::new()}
 let text=p.to_string().unwrap_or_default();
 CoTaskMemFree(Some(p.0.cast()));text
}
unsafe fn sessions(device:&IMMDevice)->Result<Vec<(String,u32,ISimpleAudioVolume)>>{
 let mgr:IAudioSessionManager2=device.Activate(CLSCTX_ALL,None)?;
 let list=mgr.GetSessionEnumerator()?;
 let mut items=vec![];
 for i in 0..list.GetCount()?{
  let Ok(c)=list.GetSession(i) else{continue};
  if c.GetState().ok()==Some(AudioSessionStateExpired){continue}
  let Ok(info)=c.cast::<IAudioSessionControl2>() else{continue};
  if let (Ok(pid),Ok(vol),Ok(raw))=(info.GetProcessId(),c.cast::<ISimpleAudioVolume>(),info.GetSessionInstanceIdentifier()){
   let id=take(raw);
   if !id.is_empty(){items.push((id,pid,vol))}
  }
 }
 Ok(items)
}
pub(crate) unsafe fn process(pid:u32)->String{
 if pid==0{return "시스템 소리".into()}
 if let Ok(h)=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,false,pid){
  let mut path=[0u16;1024];let mut len=path.len() as u32;
  let ok=QueryFullProcessImageNameW(h,PROCESS_NAME_WIN32,PWSTR(path.as_mut_ptr()),&mut len);
  let _=CloseHandle(h);
  if ok.is_ok(){
   let name=String::from_utf16_lossy(&path[..len as usize]);
   return name.rsplit('\\').next().unwrap_or("").trim_end_matches(".exe").to_string()
  }
 }
 format!("앱 {pid}")
}
unsafe fn devices(en:&IMMDeviceEnumerator)->Result<Vec<(String,String)>>{
 let list=en.EnumAudioEndpoints(eRender,DEVICE_STATE_ACTIVE)?;
 let mut out=vec![];
 let friendly=PROPERTYKEY{fmtid:GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),pid:14};
 for i in 0..list.GetCount()?{
  let Ok(device)=list.Item(i) else{continue};
  let id=take(device.GetId()?);
  let name=device.OpenPropertyStore(STGM_READ).and_then(|s|s.GetValue(&friendly))
    .map(|v|v.to_string()).unwrap_or_else(|_|format!("출력 장치 {}",i+1));
  if !id.is_empty(){out.push((id,name))}
 }
 Ok(out)
}
fn snapshot()->Result<Value>{
 com(|en|unsafe{
  let current=en.GetDefaultAudioEndpoint(eRender,eMultimedia).ok();
  let active=current.as_ref().and_then(|d|d.GetId().ok()).map(|p|take(p));
  let devices=devices(&en)?.into_iter().map(|(id,name)|json!({"active":Some(&id)==active.as_ref(),"id":id,"name":name})).collect::<Vec<_>>();
  let mut apps=vec![];
  if let Some(d)=current{
   for (id,pid,v) in sessions(&d)?{
    if let (Ok(level),Ok(muted))=(v.GetMasterVolume(),v.GetMute()){
     apps.push(json!({"id":id,"name":process(pid),"level":(level*100.).round() as u32,"muted":muted.as_bool()}));
    }
   }
  }
  Ok(json!({"devices":devices,"sessions":apps}))
 })
}
#[tauri::command]
pub async fn audio_list()->std::result::Result<Value,String>{
 snapshot().map_err(|e|e.to_string())
}
#[tauri::command]
pub async fn audio_set(id:String,level:Option<u8>,muted:Option<bool>)->std::result::Result<(),String>{
 if level.is_some_and(|v|v>100)||level.is_some()==muted.is_some(){return Err("잘못된 볼륨 요청".into())}
 com(|en|unsafe{
  let d=en.GetDefaultAudioEndpoint(eRender,eMultimedia)?;
  for (key,_,v) in sessions(&d)?{
   if key==id{
    if let Some(x)=level{v.SetMasterVolume(x as f32/100.,std::ptr::null())?}
    if let Some(x)=muted{v.SetMute(x,std::ptr::null())?}
    return Ok(true)
   }
  }
  Ok(false)
 }).map_err(|e|e.to_string())?.then_some(()).ok_or("오디오 세션이 만료되었습니다.".into())
}

// Optional Windows policy interface. QueryInterface must succeed before use.
windows_core::imp::define_interface!(Policy,PolicyVtbl,0xf8679f50_850a_41cf_9c72_430f290290c8);
#[repr(C)]
pub struct PolicyVtbl{
 base:windows_core::IUnknown_Vtbl,
 unused:[usize;10],
 set_default:unsafe extern "system" fn(*mut std::ffi::c_void,PCWSTR,ERole)->HRESULT,
}
// Master volume of the default render endpoint. The original UI only had
// volume up/down media keys, so the new layouts' volume rail needs a real
// level to display and set.
fn master() -> std::result::Result<Value, String> {
    com(|en| unsafe {
        let device = en.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
        let vol: Endpoints::IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
        let level = vol.GetMasterVolumeLevelScalar()?;
        let muted = vol.GetMute()?.as_bool();
        Ok(json!({"level": (level * 100.).round() as u32, "muted": muted}))
    }).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn audio_master(level: Option<u8>, muted: Option<bool>) -> std::result::Result<Value, String> {
    if level.is_some_and(|v| v > 100) {
        return Err("잘못된 볼륨 요청".into());
    }
    if level.is_some() || muted.is_some() {
        com(|en| unsafe {
            let device = en.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
            let vol: Endpoints::IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            if let Some(v) = level {
                vol.SetMasterVolumeLevelScalar(v as f32 / 100., std::ptr::null())?;
            }
            if let Some(m) = muted {
                vol.SetMute(m, std::ptr::null())?;
            }
            Ok(())
        }).map_err(|e| e.to_string())?;
    }
    master()
}

#[tauri::command]
pub async fn audio_output(id:String)->std::result::Result<(),String>{
 com(|en|unsafe{
  if !devices(&en)?.iter().any(|(key,_)|*key==id){return Ok(false)}
  let policy:Policy=CoCreateInstance(&GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9),None,CLSCTX_ALL)?;
  let path:Vec<u16>=id.encode_utf16().chain(Some(0)).collect();
  for role in [eMultimedia,eConsole]{
   (policy.vtable().set_default)(policy.as_raw(),PCWSTR(path.as_ptr()),role).ok()?;
  }
  Ok(take(en.GetDefaultAudioEndpoint(eRender,eMultimedia)?.GetId()?)==id)
 }).map_err(|e|e.to_string())?.then_some(()).ok_or("출력 장치를 확인해 주세요.".into())
}
#[test]
fn read_only_audio(){
 let data=snapshot().unwrap();
 println!("outputs {} sessions {}",data["devices"].as_array().unwrap().len(),data["sessions"].as_array().unwrap().len());
 for row in data["sessions"].as_array().unwrap(){assert!(row["level"].as_u64().unwrap()<=100)}
}
