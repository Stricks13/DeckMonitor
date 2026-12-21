use std::{sync::{Arc,Mutex},thread,time::{Duration,Instant}};
use tauri::{State,WebviewWindow};
#[repr(C)]
#[derive(Clone,Copy,Debug,PartialEq,Default)]
struct Point{x:i32,y:i32}
impl Point {
 fn near(self,b:Point)->bool { self.x.abs_diff(b.x)<=12 && self.y.abs_diff(b.y)<=12 }
}
#[link(name="user32")]
extern "system"{
 fn GetCursorPos(p:*mut Point)->i32;
 fn SetCursorPos(x:i32,y:i32)->i32;
}
fn position()->Option<Point>{
 let mut p=Point::default();
 (unsafe{GetCursorPos(&mut p)}!=0).then_some(p)
}
#[derive(Default)]
struct Tracker{
 enabled:bool,active:bool,
 last:Option<Point>,
 previous:Option<(Point,Instant)>,
 touch:Option<(Point,Point,Instant)>,
}
impl Tracker{
 fn sample(&mut self,p:Point,now:Instant)->Option<Point>{
  if let Some((origin,target,deadline))=self.touch{
   if now<deadline{
    if p.near(target)&&!origin.near(target) {return Some(origin)}
    if p==origin{return None}
   }
   self.touch=None;
  }
  if self.last!=Some(p){
   self.previous=self.last.map(|old|(old,now));self.last=Some(p);
  }
  None
 }
 fn start(&mut self,target:Point,p:Point,now:Instant){
  let mut origin=p;
  if p.near(target){
   if let Some(last)=self.last.filter(|q|!q.near(target)){origin=last}
   else if let Some((q,t))=self.previous{
    if now.duration_since(t)<Duration::from_millis(160){origin=q}
   }
  }
  self.touch=Some((origin,target,now));
  self.last=Some(origin);self.previous=None;
 }
}
pub struct Guard(Arc<Mutex<Tracker>>);
impl Guard{
 pub fn new()->Self{
  let shared=Arc::new(Mutex::new(Tracker::default()));
  let weak=Arc::downgrade(&shared);
  thread::spawn(move||loop{
   let Some(arc)=weak.upgrade() else{break};
   let Ok(mut g)=arc.lock() else{break};
   let wait=if g.enabled{16}else{120};
   if g.enabled && !g.active{
    if let Some(p)=position(){
     if let Some(q)=g.sample(p,Instant::now()){
      g.touch=None;
      if position()==Some(p){unsafe{SetCursorPos(q.x,q.y);}}
     }
    }
   }
   drop(g);thread::sleep(Duration::from_millis(wait));
  });
  Self(shared)
 }
}
#[tauri::command]
pub fn cursor_enabled(state:State<Guard>,enabled:bool){
 let mut g=state.0.lock().unwrap();
 *g=Tracker{enabled,last:if enabled{position()}else{None},..Default::default()};
}
#[tauri::command]
pub fn touch_cursor(window:WebviewWindow,state:State<Guard>,phase:String,x:i32,y:i32){
 let Ok(offset)=window.inner_position() else{return};
 let target=Point{x:x.saturating_add(offset.x),y:y.saturating_add(offset.y)};
 let mut g=state.0.lock().unwrap();
 if !g.enabled{return}
 let now=Instant::now();
 match phase.as_str(){
  "down"=>if let Some(p)=position(){g.start(target,p,now);g.active=true;},
  "up"|"cancel" if g.active=>{
   g.active=false;
   if let Some((origin,_,start))=g.touch{
    g.touch=if now.duration_since(start).as_secs()<60{Some((origin,target,now+Duration::from_millis(100)))}else{None};
   }
  }
  _=>{}
 }
}
#[cfg(test)]
mod tests{
 use super::*;
 const A:Point=Point{x:-728,y:100};
 const B:Point=Point{x:1700,y:1100};
 fn simulate(early:bool,end:Point,ms:u64)->Option<Point>{
  let mut g=Tracker::default();let t=Instant::now();
  g.sample(A,t);if early{g.sample(B,t);}
  g.start(B,if early{B}else{A},t);
  g.touch.as_mut().unwrap().2=t+Duration::from_millis(100);
  g.sample(end,t+Duration::from_millis(ms))
 }
 #[test]fn early_jump(){assert_eq!(simulate(true,B,20),Some(A))}
 #[test]fn late_jump(){assert_eq!(simulate(false,B,30),Some(A))}
 #[test]fn manual_move(){assert_eq!(simulate(true,Point{x:300,y:50},20),None)}
 #[test]fn no_jump(){assert_eq!(simulate(false,A,10),None)}
 #[test]fn expired(){assert_eq!(simulate(true,B,110),None)}
}
