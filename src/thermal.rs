use std::{sync::Mutex,time::{Instant,Duration}};
use windows::{core::{BSTR,PCWSTR,w},Win32::System::{Com::*,Wmi::*,Variant::VARIANT}};
type Pair=(Option<f64>,Option<f64>);
static CACHE: Mutex<(Option<Instant>,Pair,bool)>=Mutex::new((None,(None,None),false));

pub fn latest()->Pair{
 let mut state=CACHE.lock().unwrap();
 let gap=if state.1==(None,None){30}else{2};
 if !state.2 && state.0.is_none_or(|t|t.elapsed()>=Duration::from_secs(gap)){
  state.2=true;
  std::thread::spawn(||{
    let pair=read().unwrap_or_default();
    *CACHE.lock().unwrap()=(Some(Instant::now()),pair,false);
  });
 }
 if state.0.is_some_and(|t|t.elapsed().as_secs()<6){state.1}else{(None,None)}
}
fn assign(out:&mut Pair,id:&str,name:&str,kind:&str,x:f64){
 if !id.starts_with("/amdcpu/0/")&&!id.starts_with("/intelcpu/0/"){return}
 match (kind,name){
  ("Temperature","Core (Tctl/Tdie)"|"CPU Package"|"CPU (Tctl/Tdie)") if (0.0..=150.0).contains(&x)=>out.0=Some(x),
  ("Power","Package"|"CPU Package"|"CPU Package Power") if (0.0..=1500.0).contains(&x)=>out.1=Some(x),
  _=>()
 }
}
pub fn read()->Option<Pair>{
 unsafe{
  CoInitializeEx(None,COINIT_MULTITHREADED).ok().ok()?;
  struct Guard;
  impl Drop for Guard{fn drop(&mut self){unsafe{CoUninitialize()}}}
  let _guard=Guard;
  let loc:IWbemLocator=CoCreateInstance(&WbemLocator,None,CLSCTX_INPROC_SERVER).ok()?;
  let blank=BSTR::new();
  let svc=loc.ConnectServer(&BSTR::from(r"ROOT\LibreHardwareMonitor"),&blank,&blank,&blank,0,&blank,None).ok()?;
  let rows=svc.ExecQuery(&BSTR::from("WQL"),&BSTR::from("SELECT Identifier,Name,SensorType,Value FROM Sensor WHERE SensorType='Temperature' OR SensorType='Power'"),WBEM_FLAG_FORWARD_ONLY|WBEM_FLAG_RETURN_IMMEDIATELY,None).ok()?;
  let mut pair=(None,None);
  for _ in 0..512{
   let mut row=[None];let mut count=0;
   if rows.Next(500,&mut row,&mut count).is_err()||count==0{break}
   let obj=row[0].as_ref()?;
   let get=|key:PCWSTR|{let mut v=VARIANT::default();obj.Get(key,0,&mut v,None,None).ok()?;Some(v)};
   let text=|key| get(key).and_then(|v|BSTR::try_from(&v).ok()).unwrap_or_default().to_string();
   if let Some(v)=get(w!("Value")){
    if v.Anonymous.Anonymous.vt.0<=1{continue}
    if let Ok(x)=f64::try_from(&v){assign(&mut pair,&text(w!("Identifier")),&text(w!("Name")),&text(w!("SensorType")),x);}
   }
  }
  Some(pair)
 }
}
#[test]fn cpu_only(){
 let mut p=(None,None);assign(&mut p,"/gpu/0/power/0","Package","Power",90.);
 assert_eq!(p.1,None);assign(&mut p,"/amdcpu/0/power/0","Package","Power",65.);
 assert_eq!(p.1,Some(65.));
}
