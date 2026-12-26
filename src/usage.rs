use std::sync::Mutex;
use windows::Win32::{Foundation::FILETIME,System::{SystemInformation::{GlobalMemoryStatusEx,MEMORYSTATUSEX},Threading::GetSystemTimes}};
type Sample=(u64,u64,u64);
// The mobile clients and desktop poll independently. Share a recent
// measurement so nearly simultaneous reads do not reset each other's delta.
static LAST:Mutex<Option<(Sample,std::time::Instant,Option<u64>)>>=Mutex::new(None);
fn ticks(t:FILETIME)->u64{((t.dwHighDateTime as u64)<<32)|t.dwLowDateTime as u64}
fn percent((i,k,u):Sample,(pi,pk,pu):Sample)->Option<u64>{
 let all=k.checked_sub(pk)?+u.checked_sub(pu)?;
 let busy=all.checked_sub(i.checked_sub(pi)?)?;
 if all==0{return None}
 Some((100*busy+all/2)/all)
}
#[tauri::command]
pub fn usage()->Result<serde_json::Value,String>{
 let (mut i,mut k,mut u)=(FILETIME::default(),FILETIME::default(),FILETIME::default());
 let mut m=MEMORYSTATUSEX{dwLength:size_of::<MEMORYSTATUSEX>() as u32,..Default::default()};
 unsafe{
 GetSystemTimes(Some(&mut i),Some(&mut k),Some(&mut u)).map_err(|e|e.to_string())?;
 GlobalMemoryStatusEx(&mut m).map_err(|e|e.to_string())?;
 }
 let sample=(ticks(i),ticks(k),ticks(u));
 let cpu={
  let mut last=LAST.lock().unwrap();
  match *last{
   Some((_,at,Some(value))) if at.elapsed().as_millis()<200=>Some(value),
   previous=>{
    let value=previous.and_then(|(prev,_,_)|percent(sample,prev));
    *last=Some((sample,std::time::Instant::now(),value));
    value
   }
  }
 };
 let total=m.ullTotalPhys;
 let used=total-m.ullAvailPhys;
 Ok(serde_json::json!({"ramfree":m.ullAvailPhys as f64/1073741824.0,"cpu":cpu,"ram":(used*100+total/2)/total.max(1),"used":used as f64/1073741824.0,"total":total as f64/1073741824.0}))
}
#[test]fn intervals(){
 assert_eq!(percent((140,180,120),(100,100,100)),Some(60));
 assert_eq!(percent((5,5,0),(0,0,0)),Some(0));
 assert_eq!(percent((0,5,0),(0,0,0)),Some(100));
 assert_eq!(percent((0,0,0),(0,0,0)),None);
}
#[test]fn live(){
 usage().unwrap();std::thread::sleep(std::time::Duration::from_millis(240));let x=usage().unwrap();
 assert!(x["cpu"].as_u64().is_some_and(|v|v<=100));
 assert!(x["ram"].as_u64().is_some_and(|v|v<=100));
 assert!(x["total"].as_f64().unwrap()>0.0);
 println!("{x}");
}
