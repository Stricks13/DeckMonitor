use std::{collections::HashMap, sync::Mutex, time::Instant};
use windows::Win32::NetworkManagement::IpHelper::{GetIfTable2,FreeMibTable};
use serde_json::{json,Value};
type Counts=HashMap<u32,(u64,u64)>;
static PREV:Mutex<Option<(Instant,Counts,Option<(f64,f64)>)>>=Mutex::new(None);

fn rates(prev:&Counts,now:&Counts,seconds:f64)->Option<(f64,f64)>{
 if seconds<=0.0||seconds>5.0{return None}
 let mut sum=None;
 for (id,(rx,tx)) in now {
  if let Some((a,b))=prev.get(id){
   if let (Some(x),Some(y))=(rx.checked_sub(*a),tx.checked_sub(*b)){
    let total=sum.get_or_insert((0.0,0.0));
    total.0+=x as f64/1048576.0/seconds;
    total.1+=y as f64/1048576.0/seconds;
   }
  }
 }
 sum
}
pub(crate) fn network()->Option<(f64,f64)>{
 let mut prev=PREV.lock().ok()?;
 if let Some((at,_,value))=prev.as_ref(){
  if at.elapsed().as_millis()<850{return *value}
 }
 let mut ptr=std::ptr::null_mut();
 let mut counts=Counts::new();
 unsafe{
  GetIfTable2(&mut ptr).ok().ok()?;
  if ptr.is_null(){return None}
  // OS-owned variable-length table is valid until FreeMibTable.
  for row in std::slice::from_raw_parts((*ptr).Table.as_ptr(),(*ptr).NumEntries as usize){
   if row.OperStatus.0==1 && row.InterfaceAndOperStatusFlags._bitfield&1!=0 {
    counts.insert(row.InterfaceIndex,(row.InOctets,row.OutOctets));
   }
  }
  FreeMibTable(ptr.cast());
 }
 let now=Instant::now();
 let value=prev.as_ref().and_then(|(t,c,_)|rates(c,&counts,now.duration_since(*t).as_secs_f64()));
 *prev=Some((now,counts,value));value
}
#[tauri::command]
pub async fn extended(performance:bool,net:bool,thermal:bool)->Result<Value,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let mut v=if performance{crate::collector::sample()}else{json!({})};
  if net{if let Some((rx,tx))=network(){v["netin"]=json!(rx);v["netout"]=json!(tx)}}
  if thermal{let t=crate::thermal::latest();v["cputemp"]=json!(t.0);v["cpupower"]=json!(t.1)}
  v
 }).await.map_err(|e|e.to_string())
}
#[test]fn rate_reset(){
 let a=Counts::from([(1,(0,0))]);let b=Counts::from([(1,(2097152,1048576))]);
 assert_eq!(rates(&a,&b,2.),Some((1.,0.5)));assert_eq!(rates(&b,&a,1.),None);
 assert_eq!(rates(&a,&b,7.),None);
}
#[test]fn live_sensors(){
 let _=network();let _=crate::collector::sample();
 std::thread::sleep(std::time::Duration::from_millis(1050));
 let v=crate::collector::sample();println!("performance {v} net {:?} thermal {:?}",network(),crate::thermal::read());
 assert!(v.is_object());
}
