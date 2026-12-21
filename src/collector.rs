use windows::{core::PCWSTR, Win32::System::Performance::*};
use std::sync::{OnceLock,mpsc};
use serde_json::{json,Value};
include!("paths.rs");

#[derive(Default)]
struct Query{ handle:PDH_HQUERY, fields:Vec<(String,PDH_HCOUNTER)> }
impl Drop for Query{
 fn drop(&mut self){if !self.handle.is_invalid(){unsafe{PdhCloseQuery(self.handle);}}}
}
static WORKER:OnceLock<mpsc::Sender<mpsc::Sender<Value>>>=OnceLock::new();
pub fn sample()->Value{
 let worker=WORKER.get_or_init(||{
  let (tx,rx)=mpsc::channel::<mpsc::Sender<Value>>();
  std::thread::spawn(move||{
    let mut query=None;
    while let Ok(reply)=rx.recv(){let _=reply.send(collect(&mut query));}
  });
  tx
 });
 let (send,recv)=mpsc::channel();
 if worker.send(send).is_err(){return json!({})}
 recv.recv_timeout(std::time::Duration::from_millis(750)).unwrap_or(json!({}))
}
fn collect(state:&mut Option<Query>)->Value{
 let mut out=json!({});
 unsafe{
  let q=state.get_or_insert_with(||{
   let mut q=Query::default();
   if PdhOpenQueryW(PCWSTR::null(),0,&mut q.handle)==0{
    for (id,path) in paths(){
     let wide:Vec<u16>=path.encode_utf16().chain(Some(0)).collect();
     let mut c=PDH_HCOUNTER::default();
     if PdhAddEnglishCounterW(q.handle,PCWSTR(wide.as_ptr()),0,&mut c)==0{q.fields.push((id,c));}
    }
   }
   q
  });
  if q.handle.is_invalid()||PdhCollectQueryData(q.handle)!=0{*state=None;return out}
  for (id,c) in &q.fields{
   let mut v=PDH_FMT_COUNTERVALUE::default();
   if PdhGetFormattedCounterValue(*c,PDH_FMT_DOUBLE,None,&mut v)==0 && v.CStatus<=1 {
    let x=v.Anonymous.doubleValue;
    if x.is_finite() && x>=0.0 {out[id]=json!(if id.starts_with("disk"){x/1048576.0}else{x});}
   }
  }
 }
 out
}
