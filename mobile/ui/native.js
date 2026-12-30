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
  if(type==="discoveryFailed")return diagnostics.discoveryFailed();
  if(type==="network")return recovery.network();
  if(type==="resume")return resumeConnection();
  if(type==="notice")return toast(tr(value));
  if(type==="qr")return pairFromQr(value);
  if(type==="found"){
    const item=JSON.parse(value);
    if(lan(item.host)&&Number.isInteger(item.port)&&item.port>=1024&&item.port<=65535){
      const previous=foundPCs.get(item.id);
      const addresses=Array.isArray(item.hosts)?item.hosts.filter(lan).map(host=>({host,port:item.port})):[];
      if(previous&&Date.now()-previous.seen<20000)addresses.push(previous,...(previous.others||[]));
      const seen=new Set([item.host+":"+item.port]);
      item.others=addresses.filter(a=>{
        const key=a.host+":"+a.port;
        if(seen.has(key))return false;
        seen.add(key);return true;
      }).slice(0,3).map(({host,port})=>({host,port}));
      item.seen=Date.now();foundPCs.set(item.id||item.host,item);discover(false);
      recovery.discovered(item.id);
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
