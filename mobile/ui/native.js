"use strict";
const native = window.DeckNative;
let sequence=0, activeSocket=null;
const foundPCs=new Map();
class NativeSocket {
  constructor(pc) {
    this.id=++sequence;
    activeSocket=this;
    this.readyState=0;
    if(pc.direct&&pc.pin&&native.openWifi)native.openWifi(this.id,pc.host,pc.port,pc.pin);
    else native.open(this.id,pc.host,pc.port,pc.pin||"",!pc.pin);
  }
  send(data){native.send(this.id,data);}
  close(){
    if(activeSocket===this){activeSocket=null;native.disconnect();}
    if(this.wall){this.wall.reject(new Error(tr("연결 종료")));this.wall=null;}
    this.readyState=3;
  }
}
window.deckEvent=(type,id,value)=>{
  if(type==="resume")return resumeConnection();
  if(type==="notice")return toast(tr(value));
  if(type==="qr")return pairFromQr(value);
  if(type==="found"){
    const item=JSON.parse(value);
    if(lan(item.host)&&Number.isInteger(item.port)&&item.port>=1024&&item.port<=65535){
      item.seen=Date.now();foundPCs.set(item.id||item.host,item);discover(false);
    }
    return;
  }
  const s=activeSocket;
  if(!s||id!==s.id)return;
  if(type==="chunk"&&s.wall){
    const data=atob(value);s.wall.parts.push(Uint8Array.from(data,c=>c.charCodeAt(0)));
  }
  if(type==="end"&&s.wall){
    if(value)s.wall.reject(new Error(tr(value)));else s.wall.resolve(new Blob(s.wall.parts));
    s.wall=null;
  }
  if(type==="open"){s.readyState=1;s.onopen();}
  if(type==="message")s.onmessage({data:value});
  if(type==="close"){s.close();s.onclose({reason:value});}
};
window.addEventListener("error",e=>{
  const el=document.getElementById("discoverStat");
  if(el)el.textContent=tr("화면 초기화 오류 · WebView를 업데이트하세요 (")+(e.lineno||0)+")";
});
