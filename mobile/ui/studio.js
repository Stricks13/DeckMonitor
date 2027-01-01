"use strict";
const root=document.documentElement, body=document.body;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const color=v=>/^#[0-9a-f]{6}$/i.test(v);
const blank=()=>({cols:0,rows:0,order:[],wide:[],fit:"cover",x:0,y:0,zoom:1,sensor:"top",media:"bottom",volume:"auto"});
const defaults={skin:"glass",portrait:blank(),landscape:blank(),style:"theme",tone:"aqua",accent:"#63e6d8",opacity:50,panelOpacity:50,panelBlur:12,blur:12,radius:20,font:14,size:28,dim:22,
 direction:0,full:false,night:false,start:"22:00",end:"07:00",brightness:15,idle:0,chargingOnly:false,dock:false,clockBg:false,clockSize:100,clockPos:"center",drift:true,gestures:true,rules:"",tiles:{}};
let prefs={...JSON.parse(JSON.stringify(defaults)),...store.get("studio",{})},pcColors=null,editing=false,plugged=false,lastTouch=performance.now(),lastApp="",locked=false;
if(store.get("studio",{})?.panelOpacity==null){
 prefs.panelOpacity=prefs.opacity;prefs.panelBlur=prefs.blur;
}
let prefsKey="studio";
function saveFollow(){
 if(prefsKey==="studio"){
   commonFollow=settings.followTheme;saveSettings();
 }else{
   prefs.followTheme=settings.followTheme;save();
 }
}
function profileKey(){return currentPc?.id?"studio.pc."+encodeURIComponent(currentPc.id):null}
function loadProfile(){
 const key=profileKey();
 prefsKey=key&&store.get(key+".active",false)?key:"studio";
 const saved=store.get(prefsKey,store.get("studio",{}));
 prefs={...JSON.parse(JSON.stringify(defaults)),...saved};
 prefs.panelOpacity=saved.panelOpacity??prefs.opacity;prefs.panelBlur=saved.panelBlur??prefs.blur;
 settings.followTheme=prefsKey==="studio"?commonFollow:(saved.followTheme??commonFollow);
 $('[data-set="followTheme"]').classList.toggle("on",settings.followTheme);
 if(migrateTileIds(prefs))save();
 controls.forEach(fn=>fn());refresh();
}
const horizontal=()=>innerWidth>innerHeight;
function layout(){return horizontal()?prefs.landscape:prefs.portrait}
function save(){
 try{localStorage.setItem("dm."+prefsKey,JSON.stringify(prefs));return true}
 catch{toast(tr("저장 공간이 부족해요. 이미지 아이콘을 줄여 주세요"));}
}
function insert(parent,html){parent.insertAdjacentHTML("beforeend",html);return parent.lastElementChild}
function group(name,key){
 const el=document.createElement("details");el.className="card glass prefs";
 el.innerHTML='<summary>'+glyph(key)+name+'</summary>';
 $("#diag").before(el);return el;
}
const controls=[];
function field(parent,key,title,type,options,local=false){
 const row=insert(parent,'<label class="setrow"><span>'+title+'</span></label>');
 const el=insert(row, type==="select"?'<select></select>':type==="textarea"?'<textarea rows="3" maxlength="1600" placeholder="' + tr("chrome.exe=기본") + '"></textarea>':'<input type="'+type+'">');
 el.id="pref-"+key;
 if(type==="select")for(const [k,v] of Object.entries(options))el.add(new Option(v,k));
 if(type==="range"){[el.min,el.max]=options;insert(row.firstChild,'<small></small>')}
 const source=()=>local?layout():prefs;
 const sync=()=>{
   if(type==="checkbox")el.checked=source()[key];else el.value=source()[key];
   if(type==="range")row.querySelector("small").textContent=el.value+(/opacity/i.test(key)?"%":/blur/i.test(key)?"px":"");
 };
 controls.push(sync);sync();
 el.oninput=()=>{
   source()[key]=type==="checkbox"?el.checked:typeof source()[key]==="number"?+el.value:el.value;
   if(type==="range")sync();
   if(["accent","tone"].includes(key)){settings.followTheme=false;saveFollow();$('[data-set="followTheme"]').classList.remove("on")}
   if(key==="idle")recordActivity();
   if(key==="rules")lastApp="";if(key==="dock")lastPower=false;
   save();refresh();
 };
}
function button(el,id,label,fn){
 const b=insert(el,'<button class="ghost" id="'+id+'">'+label+'</button>');b.onclick=fn;return b;
}
const wallpaper=$("#bgInfo").closest(".card");
button(wallpaper,"gallery",tr("사진 · GIF · 동영상 선택"),()=>$("#fileWall").click());
const swatch=insert(wallpaper,'<label class="setrow">' + tr("단색 배경") + '<input type="color" value="#17213b"></label>').lastElementChild;
swatch.onchange=()=>setWall({solid:swatch.value}).catch(()=>toast(tr("배경 저장 실패")));
button(wallpaper,"compose",tr("배경 구도 편집"),()=>compose(true));
button(wallpaper,"resetWall",tr("기본 배경으로 복원"),()=>setWall(null).catch(()=>toast(tr("배경 저장 실패"))));
field(wallpaper,"dim",tr("배경 어둡게"),"range",[0,95]);
const theme=group(tr("테마 · 버튼 스타일"),"star");
field(theme,"skin",tr("화면 스타일"),"select",{glass:"Glass",light:"Minimal Light",oled:"OLED Dark",original:tr("이전 디자인")});
theme.append($('[data-set="followTheme"]').closest(".setrow"));
field(theme,"tone",tr("모바일 테마"),"select",{aqua:tr("아쿠아"),violet:tr("바이올렛"),sunset:tr("선셋"),mono:tr("모노")});
field(theme,"accent",tr("강조색 직접 선택"),"color");
field(theme,"style",tr("내부 아이콘"),"select",{theme:tr("A · 테마 라인"),white:tr("B · 화이트 라인"),duo:tr("C · 컬러 듀오")});
insert(theme,'<div id="sample">'+["youtube","steam","discord","files","up"].map(k=>'<span data-key="'+k+'">'+glyph(k)+'</span>').join("")+'</div>');
for(const [k,t,a,b] of [["opacity",localText("버튼 불투명도","Button opacity"),0,100],["blur",localText("버튼 흐림","Button blur"),0,30],["panelOpacity",localText("패널 불투명도","Panel opacity"),0,100],["panelBlur",localText("패널 흐림","Panel blur"),0,30],["radius",tr("모서리"),0,36],["size",tr("아이콘 크기"),16,44],["font",tr("글자 크기"),10,21]])field(theme,k,t,"range",[a,b]);
button(theme,"sampleBg",localText("미리보기 배경 전환","Switch preview background"),()=>$("#sample").classList.toggle("pattern"));
const arrangement=group(tr("화면 방향 · 배치"),"rotate");
field(arrangement,"direction",tr("화면 방향"),"select",[tr("자동 회전"),tr("세로"),tr("가로"),tr("역세로"),tr("역가로")]);
field(arrangement,"full",tr("전체 화면"),"checkbox");
insert(arrangement,'<p class="sub" id="which"></p>');
$("#colsSel").closest(".setrow").remove();
if(settings.cols&&!store.get("studio",null)){
 prefs.portrait.cols=prefs.landscape.cols=settings.cols;save();
}
settings.cols=0;
field(arrangement,"cols",tr("열 수"),"select",{0:tr("자동"),2:2,3:3,4:4,5:5,6:6,7:7,8:8},true);
field(arrangement,"rows",tr("한 화면의 행 수"),"select",{0:tr("자동"),1:1,2:2,3:3,4:4,5:5,6:6},true);
field(arrangement,"sensor",tr("센서"),"select",{top:tr("위"),bottom:tr("아래"),hide:tr("숨김")},true);
field(arrangement,"media",tr("미디어"),"select",{top:tr("위"),bottom:tr("아래"),hide:tr("숨김")},true);
field(arrangement,"volume",tr("볼륨"),"select",{auto:tr("자동"),left:tr("왼쪽"),right:tr("오른쪽"),bottom:tr("아래"),hide:tr("숨김")},true);
field(arrangement,"gestures",tr("밀어서 폴더 · 볼륨 조절"),"checkbox");
insert(arrangement,'<p class="sub">' + localText("덱 상단 연필을 누르면 버튼 추가, 폴더 관리, PC 동기화가 보여요. 버튼을 눌러 빼거나 길게 눌러 이동하세요. 모바일 덱은 이 기기에만 저장됩니다.","Tap the pencil to add buttons, manage folders or sync with PC. Tap a button to remove it or hold to move. The mobile deck stays on this device.") + '</p>');
const individual=insert(arrangement,'<label class="setrow">'+localText("이 PC만 별도 설정","Separate settings for this PC")+'<input type="checkbox" id="pcProfile"></label>').lastChild;
controls.push(()=>{individual.disabled=!profileKey();individual.checked=prefsKey!=="studio"});
individual.onchange=()=>{
 const key=profileKey();
 if(!key||!save()||(individual.checked&&!store.get(key,null)&&!store.set(key,{...prefs,followTheme:settings.followTheme}))||!store.set(key+".active",individual.checked)){
   individual.checked=!individual.checked;return toast(localText("저장 실패","Could not save"));
 }
 loadProfile();
};
let undoCopy;
const copy=button(arrangement,"copyOrientation",localText("반대 방향으로 배치 복사","Copy to other orientation"),()=>{
 const dest=horizontal()?"portrait":"landscape";
 const msg=(horizontal()?localText("가로 → 세로","Landscape → Portrait"):localText("세로 → 가로","Portrait → Landscape"))+" · "+layout().cols+" × "+layout().rows+" · "+localText("배치와 배경 구도를 덮어쓸까요? (0은 자동)","Replace layout and framing? (0 means automatic)");
 if(!confirm(msg))return;
 undoCopy={dest,old:prefs[dest],owner:prefs};
 prefs[dest]=JSON.parse(JSON.stringify(layout()));
 if(!save()){prefs[dest]=undoCopy.old;return}
 undo.hidden=false;
});
const undo=button(arrangement,"undoOrientation",localText("복사 취소","Undo copy"),()=>{
 if(undoCopy?.owner===prefs){prefs[undoCopy.dest]=undoCopy.old;save();controls.forEach(f=>f());refresh()}
 undo.hidden=true;
});undo.hidden=true;controls.push(()=>{if(undoCopy?.owner!==prefs)undo.hidden=true});
const clock=group(tr("시계 · 야간 · 충전 거치"),"clock");
field(clock,"clockBg",tr("시계에 배경 표시"),"checkbox");
field(clock,"clockSize",tr("시계 크기"),"range",[50,145]);
field(clock,"clockPos",tr("시계 위치"),"select",{start:tr("위"),center:tr("가운데"),end:tr("아래")});
field(clock,"drift",tr("번인 완화 · 1분마다 이동"),"checkbox");
field(clock,"idle",tr("미사용 시 시계"),"select",{0:tr("사용 안 함"),30:tr("30초"),60:tr("1분"),300:tr("5분"),600:tr("10분"),1800:tr("30분")});
insert(clock,'<p class="sub">' + tr("앱을 열어 둔 동안 동작해요. 화면이 먼저 꺼지면 동작 설정에서 화면 꺼짐 방지를 켜세요.") + '</p>');
field(clock,"chargingOnly",tr("화면 꺼짐 방지 · 충전 중만"),"checkbox");
field(clock,"dock",tr("충전 연결 시 시계 자동 시작"),"checkbox");
field(clock,"night",tr("야간 자동 밝기"),"checkbox");
field(clock,"start",tr("시작"),"time");field(clock,"end",tr("종료"),"time");
field(clock,"brightness",tr("야간 밝기 (%)"),"range",[2,80]);
const profile=group(tr("PC 앱별 자동 전환"),"monitor");
insert(profile,'<p class="sub">' + tr("PC 모바일 연결 설정에서 활성 앱 이름 공유를 허용하세요. 한 줄에 하나씩 실행 파일명=덱 폴더명을 입력합니다.") + '</p>');
field(profile,"rules",tr("전환 규칙"),"textarea");
insert(profile,'<p id="foreground"></p>');
const backup=group(tr("설정 백업 · 복원"),"files");
insert(backup,'<p class="sub">' + tr("테마, 배치, 구도, 시계, 앱 전환 규칙과 버튼 아이콘을 포함합니다. 배경 원본과 연결 정보는 제외합니다.") + '</p>');
button(backup,"export",tr("설정 파일 저장"),exportPrefs);
button(backup,"import",tr("파일에서 복원"),()=>$("#filePrefs").click());
insert(body,'<input hidden type="file" id="filePrefs" accept="application/json"><input hidden type="file" id="fileWall" accept="image/*,video/*"><input hidden type="file" id="fileIcon" accept="image/*">');
for(const [key,id] of [["cpu","sCpu"],["ram","sRam"],["gpu","sGpu"]]){
 const box=$("#"+id).parentElement;
 box.classList.add("statBox");
 const plot=document.createElementNS("http://www.w3.org/2000/svg","svg");
 plot.setAttribute("viewBox","0 0 100 18");plot.setAttribute("preserveAspectRatio","none");
 plot.setAttribute("aria-hidden","true");plot.classList.add("spark",key);
 const line=document.createElementNS(plot.namespaceURI,"path");line.id="mini-"+key;
 plot.append(line);box.append(plot);
}
insert($(".sensorline"),'<span id="latency"></span>');
for(const [q,k,t=""] of [["#edit","edit"],["#rotate","rotate"],["#lock","lock"],[".logo","monitor"],["#qrBtn span[style]","qr"],[".playrow>span","music"],[".volrow>span","up"],["#rail>span","up"],["[data-media='media.prev']","prev"],["[data-media='media.next']","next"],["#wolBtn","power",tr("PC 켜기 (WoL)")],["#clockBtn","clock",tr("시계 모드")],["[data-nav=deck]","homeDock",tr("덱")],["[data-nav=detail]","sound",tr("볼륨·센서")],["[data-nav=settings]","options",tr("설정")]]){
 $(q).innerHTML=glyph(k)+" "+t;
}
const palettes={aqua:["#63e6d8","#57b8ff","#10233a"],violet:["#d4acff","#8895ff","#312449"],sunset:["#ffb585","#ff7b98","#432230"],mono:["#ffffff","#acb9c4","#15181e"]};
$("#pref-tone").addEventListener("input",()=>{prefs.accent=palettes[prefs.tone][0];$("#pref-accent").value=prefs.accent;save();paint()});
let solidWall=null;
function luminance(hex,scale=1){
 const [r,g,b]=hex.slice(1).match(/../g).map(pair=>{
   const c=parseInt(pair,16)*scale/255;
   return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
 });
 return .2126*r+.7152*g+.0722*b;
}
// Preserve the selected hue while making bright icons legible on light surfaces.
function ink(hex){
 const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16));
 const min=Math.min(...rgb),max=Math.max(...rgb);
 if(max-min<16)return "#253044";
 const shade=rgb.map(v=>Math.round((v-min)*.52));
 return "#"+shade.map(v=>v.toString(16).padStart(2,"0")).join("");
}
function paint(){
 const [,second,base]=palettes[prefs.tone], pc=settings.followTheme?pcColors:null;
 const presetAccent={light:"#2053e7",oled:"#c2fc38",glass:"#ffca90"}[prefs.skin];
 const accent=color(pc?.accent)?pc.accent:(prefs.tone==="aqua" && prefs.accent===palettes.aqua[0] && presetAccent || prefs.accent);
 if(prefs.skin==="original")delete body.dataset.skin;else body.dataset.skin=prefs.skin;
 const vars={accent,accent2:color(pc?.accent2)?pc.accent2:second,panel:base+Math.round(prefs.panelOpacity*2.55).toString(16).padStart(2,"0"),tileAlpha:prefs.opacity/100,panelAlpha:prefs.panelOpacity/100,panelBlur:prefs.panelBlur+"px"};
 for(const k of ["blur","radius","size","font"])vars[k]=prefs[k]+"px";
 for(const [k,v] of Object.entries(vars))root.style.setProperty("--"+k,v);
 body.dataset.style=prefs.style;
 root.style.setProperty("--ink",ink(accent));window.dispatchEvent(new Event("pc-color"));
 root.style.setProperty("--light-panel","rgba(255,255,255,"+prefs.panelOpacity/100+")");
}
function ordered(arr){
 if(mobileDeck.split())return arr;
 const order=layout().order;
 const rank=id=>order.includes(id)?order.indexOf(id):Infinity;
 return [...arr].sort((a,b)=>rank(a.id)-rank(b.id));
}
function drawIcon(el,b){
 const choice=prefs.tiles[b.id];
 if(typeof choice==="string"&&choice.startsWith("data:image/png;base64,")){
   const img=new Image();img.src=choice;el.append(img);return;
 }
 const raw=choice||b.iconKey||b.id.split(":").pop().replace(/^btn_/,"");
 const k=({volup:"up",voldown:"down",night:"dim",m1:"youtube",m2:"play",m3:"music",m4:"sound",m5:"mediaDock",m6:"capture",s_lock:"lock",s_task:"monitor"})[raw]||raw;
 el.dataset.key=k;el.innerHTML=glyph(k);
}
const sheet=insert(body,'<dialog id="sheet"></dialog>');
function openSheet(title){
 delete sheet.dataset.timer;delete sheet.dataset.deckEdit;sheet.replaceChildren();sheet.scrollTop=0;insert(sheet,"<h3></h3>").textContent=title;
 button(sheet,"cancel",tr("닫기"),()=>sheet.close());
 sheet.showModal();
}
function editTile(b){
 const l=layout(),ids=ordered(deck.folders[activeFolder].buttons).map(x=>x.id);
 openSheet(b.label);
 sheet.dataset.deckEdit="1";
 button(sheet,"removeTile",localText("모바일 덱에서 빼기","Remove from mobile deck"),()=>mobileDeck.remove(b));
 const end=()=>{save();renderDeck();sheet.close()};
 for(const [step,title] of [[-1,tr("앞으로")],[1,tr("뒤로")]]){
   const i=ids.indexOf(b.id);
   button(sheet,"step"+step,title,()=>{
     mobileDeck.move(b.id,i+step);
   }).disabled=!ids[i+step];
 }
 button(sheet,"wide",l.wide.includes(b.id)?tr("한 칸으로"):tr("두 칸으로"),()=>{
   l.wide=l.wide.includes(b.id)?l.wide.filter(id=>id!==b.id):[...l.wide,b.id];end();
 });
 if(b.kind==="sensor")return;
 const select=k=>{if(k)prefs.tiles[b.id]=k;else delete prefs.tiles[b.id];end()};
 button(sheet,"original",tr("기본 아이콘"),()=>select(null));
 button(sheet,"upload",tr("사진으로 지정"),()=>{
   const input=$("#fileIcon");input.value="";
   input.onchange=async()=>{
     if(!input.files[0])return;
     const img=new Image();img.src=URL.createObjectURL(input.files[0]);
     try{
       await img.decode();const c=document.createElement("canvas");c.width=c.height=96;
       const scale=96/Math.max(img.width,img.height),w=img.width*scale,h=img.height*scale;
       c.getContext("2d").drawImage(img,(96-w)/2,(96-h)/2,w,h);select(c.toDataURL());
     }catch{toast(tr("이미지를 열 수 없어요"))}finally{URL.revokeObjectURL(img.src)}
   };input.click();
 });
 const list=insert(sheet,'<div class="choices"></div>');
 for(const k of Object.keys(icons))button(list,"symbol-"+k,glyph(k),()=>select(k)).ariaLabel=k;
}
$("#edit").onclick=()=>{
 editing=!editing;$("#edit").classList.toggle("active",editing);
 renderDeck();
 toast(editing?localText("눌러서 편집 · 길게 눌러 이동 · ✓ 완료","Tap to edit · Hold to move · ✓ Done"):tr("편집 완료"));
};
$("#rotate").onclick=()=>{
 openSheet(tr("화면 방향"));
 for(const opt of $("#pref-direction").options)button(sheet,"mode"+opt.value,opt.text,()=>{
   prefs.direction=Number(opt.value);save();sheet.close();refresh();controls.forEach(f=>f());
 });
};
let gesture;
$("#buttonGrid").addEventListener("touchstart",e=>{gesture=e.touches.length===1?e.touches[0]:null},{passive:true});
$("#buttonGrid").addEventListener("touchend",e=>{
 if(!gesture||editing||!prefs.gestures)return;
 const dx=e.changedTouches[0].clientX-gesture.clientX,dy=e.changedTouches[0].clientY-gesture.clientY;
 if(Math.abs(dx)>Math.max(60,Math.abs(dy)*2)){
   const n=deck.folders.length;if(!n)return;activeFolder=(activeFolder+(dx>0?-1:1)+n)%n;renderDeck();
 }
 gesture=null;
});
let drag;
const track=$("#mediaTitle").parentNode;
track.style.touchAction="none";
track.onpointerdown=e=>{drag={y:e.clientY,v:audio.master*100};track.setPointerCapture(e.pointerId)};
track.onpointermove=e=>{if(drag&&prefs.gestures&&Math.abs(e.clientY-drag.y)>6)onMasterVol(clamp(Math.round(drag.v+(drag.y-e.clientY)/2),0,100))};
track.onlostpointercapture=()=>drag=null;
function telemetry(p){
 const [rx,tx]=p.network||[];
 $("#rates").textContent=(rx!=null?"↓ "+rx.toFixed(2)+"   ↑ "+tx.toFixed(2)+" MiB/s":tr("네트워크 정보 없음"))+(p.battery!=null?tr(" · 배터리 ")+p.battery+"%":"");
 $("#power").disabled=!(currentPc?.pin&&p.powerAllowed&&ready);
 const app=p.foreground||"";
 $("#foreground").textContent=app?tr("활성 앱 · ")+app:tr("앱 이름 공유 대기 중");
 if(lastApp===app||editing||!deck)return;
 lastApp=app;
 const normalize=s=>s.trim().toLowerCase().replace(/\.exe$/,"");
 for(const line of prefs.rules.split("\n")){
   const [process,name]=line.split("=");
   if(app&&normalize(process)===normalize(app)){
     const i=deck.folders.findIndex(f=>f.name===name?.trim());
     if(i>=0){activeFolder=i;renderDeck();break}
   }
 }
}
function hold(el,fn){
 let timer;
 el.oncontextmenu=e=>e.preventDefault();
 const cancel=()=>{clearTimeout(timer);el.classList.remove("holding")};
 el.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   el.setPointerCapture(e.pointerId);el.classList.add("holding");
   timer=setTimeout(()=>{cancel();if(!document.hidden&&el.getClientRects().length)fn()},1800);
 };
 el.onpointermove=e=>{const r=el.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)cancel()};
 el.onpointerup=el.onpointercancel=el.onlostpointercapture=cancel;
 const off=()=>window.removeEventListener("blur",cancel);
 el.addEventListener("pointerdown",()=>window.addEventListener("blur",cancel));
 el.addEventListener("lostpointercapture",off);
}
button($("#wolBtn").parentNode,"power",tr("PC 잠금 · 전원 제어"),()=>{
 const session=ws;
 openSheet(tr("PC 전원 제어"));
 if(sensors.sleepTimer?.action||sensors.sleepTimer?.executing){
   insert(sheet,'<p class="sub"></p>').textContent=localText("다른 전원 동작은 취침 타이머를 먼저 취소하세요.","Cancel the sleep timer before using other power actions.");
 }
 insert(sheet,'<p class="sub">' + tr("저장하지 않은 작업을 잃을 수 있어요. 실행할 버튼을 1.8초 동안 누르세요.") + '</p>');
 for(const [action,name] of Object.entries({lock:tr("잠금"),sleep:tr("절전"),restart:tr("재시작"),shutdown:tr("종료하기")})){
   const b=button(sheet,"do-"+action,name,null);
   if(action!=="lock" && (sensors.sleepTimer?.action || sensors.sleepTimer?.executing)) b.disabled=true;
   hold(b,()=>{
     if(sheet.open&&session===ws&&ready&&currentPc?.pin&&sensors.powerAllowed)send("power",{action});
     sheet.close();
   });
 }
}).disabled=true;
insert($("#power").parentNode,'<p class="sub">' + tr("전원 제어는 보안 연결 후 PC에서 기기별로 허용하세요.") + '</p>');
const guard=insert(body,'<div id="guard" hidden><button class="ghost">' + tr("길게 눌러 잠금 해제") + '</button></div>');
$("#lock").onclick=()=>{guard.hidden=false;locked=true};
hold(guard.firstChild,()=>{guard.hidden=true;locked=false;recordActivity()});
setInterval(()=>{if(ready&&!demo&&!document.hidden)send("ping",{stamp:Date.now()});else $("#latency").textContent=""},5000);

// Wallpaper blobs are private to the WebView origin. Commit after successful decoding.
function wallStore(record){
 return new Promise((resolve,reject)=>{
   const open=indexedDB.open("DeckWall",1);
   open.onupgradeneeded=()=>open.result.createObjectStore("media");
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
     const db=open.result,tx=db.transaction("media",record===undefined?"readonly":"readwrite"),data=tx.objectStore("media");
     const op=record===undefined?data.get(1):record?data.put(record,1):data.delete(1);
     tx.oncomplete=()=>{db.close();resolve(op.result)};
     tx.onabort=()=>{db.close();reject(tx.error)};
   };
 });
}
let wallVersion=0,wallTimer,composing=false;
function wallMessage(meta){
 if(meta.kind==="solid"||meta.kind==="none")$("#modal").classList.remove("on");
 if(meta.kind==="solid"){
   bgMeta=meta;
   if(wallTimer){
     clearTimeout(wallTimer);wallTimer=null;
     const hex=meta.color;
     if(color(hex)&&confirm(localText("PC의 단색 배경을 적용할까요? ","Apply the PC background color? ")+hex))
       setWall({solid:hex}).catch(()=>toast(tr("배경 저장 실패")));
   }
   return;
 }
 if(meta.kind!=="none"&&meta.sha256&&bgMeta?.sha256===meta.sha256&&!wallTimer&&settings.bgAskedFor===meta.sha256)return;
 bgMeta=meta;
 if(wallTimer){
   clearTimeout(wallTimer);wallTimer=null;
   if(meta.kind==="none")toast(tr("PC에서 파일 배경을 지정하세요"));else fetchBackground();
 }else if(meta.kind!=="none"&&!composing&&!locked&&!clockOn())maybeAskBackground();
}
function requestWall(){
 if(demo)return fetchBackground();
 if(!ready)return toast(tr("PC 연결을 확인하세요"));
 if(wallTimer)return;
 clearTimeout(wallTimer);toast(tr("PC 배경 확인 중…"));
 wallTimer=setTimeout(()=>{wallTimer=null;toast(tr("PC 배경 응답이 없어요. 다시 시도하세요"))},15000);
 send("background.request",{});
}
async function setWall(record,restore=false){
 const version=++wallVersion;
 let node,url;
 try{
   if(restore)record=await wallStore();
   if(record?.blob){
     const file=record.blob;
     if(file.size>256*1024*1024)throw Error(tr("최대 256MB까지 지원해요"));
     url=URL.createObjectURL(file);
     node=document.createElement(record.video?"video":"img");
     await new Promise((resolve,reject)=>{
       if(record.video){node.loop=node.muted=node.playsInline=true;node.onloadeddata=resolve}
       else node.onload=resolve;
       node.onerror=()=>reject(Error(tr("기기에서 재생할 수 없는 파일이에요")));
       node.src=url;
     });
   }
   if(version!==wallVersion){if(url)URL.revokeObjectURL(url);return}
   if(!restore){
     await wallStore(record);
     if(version!==wallVersion){if(url)URL.revokeObjectURL(url);return}
     for(const side of [prefs.portrait,prefs.landscape])Object.assign(side,{x:0,y:0,zoom:1,fit:"cover"});
     save();
   }
   $("#bg").replaceChildren(...(node?[node]:[]));
   solidWall=color(record?.solid)?record.solid:null;
   if(solidWall)swatch.value=solidWall;
   $("#bg").style.background=solidWall||(node?"#000":"");
   if(backgroundUrl)URL.revokeObjectURL(backgroundUrl);backgroundUrl=url;
   $("#bgInfo").textContent=record?.name||(record?.solid?tr("단색"):tr("기본 배경"));
   frame();playWall();
 }catch(e){if(url)URL.revokeObjectURL(url);throw e}
}
$("#fileWall").onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{await setWall({blob:f.slice(0,f.size,f.type),video:f.type.startsWith("video"),name:f.name});compose(true)}
 catch(err){toast(tr("배경 저장 실패 · ")+err.message)}
 e.target.value="";
};
const editor=insert(body,'<div id="editor" hidden><div id="surface"></div><div class="wall-toolbar"><select id="fit"><option value="cover">' + tr("채우기") + '</option><option value="contain">' + tr("맞추기") + '</option><option value="none">' + tr("원본") + '</option></select><input type="range" min="0.25" max="5" step=".01" id="zoom"><button id="resetFrame">' + tr("초기화") + '</button><button id="done">' + tr("완료") + '</button></div></div>');
function frame(){
 const node=$("#bg").firstElementChild,l=layout();
 if(node){
   const width=node.videoWidth||node.naturalWidth,height=node.videoHeight||node.naturalHeight;
   const ratio=l.fit==="none"?1:(l.fit==="cover"?Math.max:Math.min)(innerWidth/width,innerHeight/height);
   const w=width*ratio*l.zoom,h=height*ratio*l.zoom;
   const offset=(value,limit)=>l.fit==="cover"&&l.zoom>=1?clamp(value,-limit,limit):value;
   node.style.width=w+"px";node.style.height=h+"px";
   node.style.margin="0";node.style.position="absolute";
   node.style.left=((innerWidth-w)/2+offset(l.x*innerWidth,Math.max(0,(w-innerWidth)/2)))+"px";
   node.style.top=((innerHeight-h)/2+offset(l.y*innerHeight,Math.max(0,(h-innerHeight)/2)))+"px";
 }
 $("#zoom").value=l.zoom;$("#fit").value=l.fit;
}
function compose(on){
 if(on&&!$("#bg").firstChild)return toast(tr("사진이나 영상을 먼저 선택하세요"));
 composing=on;editor.hidden=!on;body.classList.toggle("composing",on);
 if(on)toast(tr("드래그로 이동 · 두 손가락으로 확대"));
 save();frame();playWall();
}
$("#done").onclick=()=>compose(false);
$("#fit").onchange=e=>{layout().fit=e.target.value;frame()};
$("#zoom").oninput=e=>{layout().zoom=+e.target.value;frame()};
$("#resetFrame").onclick=()=>{Object.assign(layout(),{x:0,y:0,zoom:1,fit:"cover"});frame()};
const points=new Map(),surface=$("#surface");
function midpoint(){
 const [a,b=a]=[...points.values()];
 return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)};
}
surface.onpointerdown=e=>{surface.setPointerCapture(e.pointerId);points.set(e.pointerId,e)};
surface.onlostpointercapture=e=>points.delete(e.pointerId);
surface.onpointermove=e=>{
 if(!points.has(e.pointerId))return;
 const before=midpoint();points.set(e.pointerId,e);const after=midpoint(),l=layout();
 l.x=clamp(l.x+(after.x-before.x)/innerWidth,-2,2);
 l.y=clamp(l.y+(after.y-before.y)/innerHeight,-2,2);
 if(before.d>1)l.zoom=clamp(l.zoom*after.d/before.d,.25,5);
 frame();
};
const clockOn=()=>$("#clockScreen").classList.contains("on");
let night=false,displayState="",dockStarted=false;
function playWall(){
 const hide=clockOn()&&!prefs.clockBg;
 body.classList.toggle("clocking",clockOn());
 $("#clockScreen").style.background=hide?"black":"transparent";
 $("#bg").style.visibility=hide?"hidden":"";
 const bundled=!solidWall&&!$("#bg").firstElementChild;
 body.classList.toggle("bundled",bundled);
 const white=bundled&&prefs.skin==="light";
 const shade=composing?0:white?(night?.32:0):Math.min(.96,prefs.dim/100+(night?.32:0));
 root.style.setProperty("--shade",shade);
 const light=white||!!solidWall && luminance(solidWall,1-shade)>.18;
 const app=$("#app");
 if(app.classList.contains("light")!==light){
   app.classList.toggle("light",light);
   drawGraph();
 }
 $("#clockScreen").classList.toggle("light",light&&!hide);
 const v=$("#bg video");
 if(v){if(hide||document.hidden)v.pause();else v.play().catch(()=>{})}
}
function moveClock(){
 tickClock();
 const t=Math.floor(Date.now()/60000);
 $("#clockScreen").style.justifyContent=prefs.clockPos;
 for(const el of $("#clockScreen").children)el.style.transform=prefs.drift?"translate("+Math.round(Math.sin(t)*10)+"px,"+Math.round(Math.cos(t)*9)+"px)":"";
 $("#clockTime").style.fontSize=Math.min(innerWidth*.21,innerHeight*.29)*prefs.clockSize/100+"px";
}
function switchClock(on){
 $("#clockScreen").classList.toggle("on",on);
 if(!on)dockStarted=false;
 recordActivity();playWall();moveClock();keepAwake();reportView();
}
$("#clockBtn").onclick=()=>switchClock(true);
$("#clockScreen").onclick=()=>switchClock(false);
// Count user interaction, never telemetry, repainting or a control retaining focus.
let idleTimer;
function idleBlocked(){
 return document.hidden || sheet.open || composing || locked ||
   (editing && $("#scr-deck").classList.contains("on")) ||
   $("#modal").classList.contains("on") ||
   ($("#scr-connect").classList.contains("on") && $("#manual").open);
}
function checkIdle(){
 if(!prefs.idle || clockOn() || idleBlocked())return;
 const remaining=prefs.idle*1000-(performance.now()-lastTouch);
 if(remaining<=0)switchClock(true);
 else if(!idleTimer)idleTimer=setTimeout(()=>{idleTimer=null;checkIdle()},Math.ceil(remaining));
}
function recordActivity(){
 lastTouch=performance.now();
 clearTimeout(idleTimer);idleTimer=null;
 checkIdle();
}
for(const type of ["pointerdown","pointerup","pointercancel","keydown","wheel","input","change"])
 document.addEventListener(type,recordActivity,{capture:true,passive:true});
document.addEventListener("visibilitychange",()=>{
 recordActivity();displayState="";playWall();if(!document.hidden)updateDisplay();
});
function updateDisplay(){
 const now=new Date().toTimeString().slice(0,5),{start,end}=prefs;
 night=prefs.night&&(start>end?now>=start||now<end:now>=start&&now<end);
 const args=[prefs.direction,prefs.full,night?prefs.brightness:-1];
 if(displayState!==String(args)){native?.display?.(...args);displayState=String(args);playWall()}
}
const clockStatus=insert(clock,'<p class="sub" id="clockStatus"></p>');
let standRun=null;
const standInfo=insert(clock,'<p class="sub"></p>');
const standTest=button(clock,"standTest",localText("거치 상태 측정 시작","Start stand test"),()=>{
 if(standRun){
   standSample(true);standRun=null;
   standTest.textContent=localText("거치 상태 측정 시작","Start stand test");
 }else{
   standRun={start:Date.now(),last:0,reconnects:0,first:native.batterySample()};
   standSample(true);standTest.textContent=localText("측정 종료","Stop test");
 }
});
standTest.hidden=!native?.batterySample;
function standSample(force=false){
 if(!standRun||(!force&&Date.now()-standRun.last<60000))return;
 standRun.last=Date.now();
 standInfo.textContent=Math.floor((standRun.last-standRun.start)/60000)+localText("분 · 배터리 "," min · Battery ")+
   (standRun.first||"—")+" → "+(native.batterySample()||"—")+localText(" · 재연결 "," · Reconnects ")+standRun.reconnects;
}
function clockInfo(){
 const left=Math.max(0,Math.ceil(prefs.idle-(performance.now()-lastTouch)/1000));
 clockStatus.textContent=!prefs.idle?localText("유휴 시계 꺼짐","Idle clock off"):
 idleBlocked()?localText("편집 또는 대화 중에는 대기해요","Paused during editing or dialogs"):
 localText("시계 전환까지 ","Clock in ")+Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
}
function tick(){
 if(document.hidden)return;
 clockInfo();standSample();
 const power=!!native?.plugged?.();
 if(plugged!==power){
   plugged=power;keepAwake();
   if(!power){lastPower=false;if(dockStarted)switchClock(false)}
 }
 updateDisplay();
 if(clockOn()){moveClock();return}
 if(idleBlocked())return;
 if(prefs.dock&&power&&!dockStarted&&lastPower!==true){dockStarted=true;switchClock(true)}
 else checkIdle();
 lastPower=power;
}
let lastPower=false;
function arrangeRows(){
 const grid=$("#buttonGrid"),h=grid.clientHeight,rows=layout().rows;
 grid.style.gridAutoRows=rows&&h?Math.max(56,(h-4-(rows-1)*parseFloat(getComputedStyle(grid).rowGap))/rows)+"px":"";
}
new ResizeObserver(arrangeRows).observe($("#buttonGrid"));
function refresh(){
 const l=layout();
 $("#which").textContent=(horizontal()?tr("가로"):tr("세로"))+tr(" 배치 · 방향별로 저장됩니다");
 for(const k of ["media","sensor","volume"])body.dataset[k]=l[k];
 applyAdaptive();paint();frame();playWall();updateDisplay();moveClock();renderDeck();arrangeRows();keepAwake();
}
addEventListener("resize",()=>{controls.forEach(f=>f());refresh()});
function exportPrefs(){
 const data=JSON.stringify({format:"deck-1",prefs,follow:settings.followTheme});
 if(data.length>3900000)return toast(tr("백업 크기를 줄이려면 사진 아이콘을 줄여 주세요"));
 if(native?.exportSettings)return native.exportSettings(data);
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));a.download="DeckMonitor.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function validated(data){
 const check=ok=>{if(!ok)throw Error("format")};
 check(data.format==="deck-1"&&typeof data.follow==="boolean");
 function copy(schema,input){
   const out={};
   for(const [key,d] of Object.entries(schema)){
     const v=input[key]??(key==="skin"?"original":key==="panelOpacity"?input.opacity:key==="panelBlur"?input.blur:undefined),el=$("#pref-"+key);
     check(typeof d===typeof v&&v!==null);
     if(Array.isArray(d))check(Array.isArray(v)&&v.length<=2000&&v.every(id=>typeof id==="string"&&id.length<=256));
     else if(key==="tiles"){
       check(!Array.isArray(v));
       for(const [id,k] of Object.entries(v))check(id.length<=256&&typeof k==="string"&&(Object.keys(icons).includes(k)||/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(k)));
     }else if(typeof d==="object"){out[key]=copy(d,v);continue}
     else if(el?.tagName==="SELECT")check([...el.options].some(o=>o.value===String(v)));
     else if(el?.type==="range")check(Number.isInteger(v)&&v>=+el.min&&v<=+el.max);
     else if(key==="fit")check(["cover","contain","none"].includes(v));
     else if(key==="zoom")check(v>=.25&&v<=5);
     else if(key==="x"||key==="y")check(Math.abs(v)<=2);
     else if(key==="accent")check(color(v));
     else if(key==="rules")check(v.length<=1600);
     else if(el?.type==="time")check(/^([01]\d|2[0-3]):[0-5]\d$/.test(v));
     else check(typeof d==="boolean");
     out[key]=v;
   }
   return out;
 }
 return copy(defaults,data.prefs);
}
$("#filePrefs").onchange=async e=>{
 const file=e.target.files[0];if(!file)return;e.target.value="";
 try{
   if(file.size>4000000)throw Error();
   const data=JSON.parse(await file.text()),next=validated(data);
   if(!confirm(tr("현재 화면 설정을 백업 내용으로 바꿀까요?")))return;
   migrateTileIds(next);
   if(prefsKey!=="studio")next.followTheme=data.follow;
   const dst="dm."+prefsKey,old=localStorage.getItem(dst);
   try{
     localStorage.setItem(dst,JSON.stringify(next));
     try{if(prefsKey==="studio"){localStorage.setItem("dm.settings",JSON.stringify({...settings,followTheme:data.follow}));commonFollow=data.follow}}
     catch(err){if(old===null)localStorage.removeItem(dst);else localStorage.setItem(dst,old);throw err}
   }catch{return toast(localText("저장 실패 · 이전 설정을 확인하세요","Could not save · Check previous settings"))}
   prefs=next;recordActivity();settings.followTheme=data.follow;
   $('[data-set="followTheme"]').classList.toggle("on",data.follow);
   controls.forEach(f=>f());refresh();toast(tr("설정을 복원했어요"));
 }catch{toast(tr("유효한 DeckMonitor 설정 파일을 선택하세요"))}
};
refresh();setWall(null,true).catch(()=>toast(tr("배경을 다시 선택해 주세요")));tick();setInterval(tick,2000);

// Keep the same controls and listeners when switching between search and categories.
(()=>{
 const t=localText,scroll=$("#scr-settings .scroll"),devices=$("#pcSwitch").closest(".card");
 const lang=scroll.querySelector(".language").closest(".card"),behavior=$("#clockBtn").closest(".card");
 const tools=insert($("#scr-settings"),'<div class="findSettings"><input type="search"><div class="shortcuts"></div></div>');
 scroll.before(tools);$("#scr-settings>p").hidden=true;
 const search=tools.firstChild,links=tools.lastChild;
 const scope=document.createElement("small");scope.className="scope";
 const showScope=()=>scope.textContent=prefsKey==="studio"?t("화면 설정 · 공통","Display · Shared"):t("화면 설정 · ","Display · ")+(currentPc?.name||"PC");
 controls.push(showScope);showScope();tools.after(scope);
 const alias=insert(devices,'<label class="setrow"><span>'+t("이 기기 이름","This device name")+'</span><input id="phoneName" type="text" maxlength="32"></label>').lastChild;
 alias.placeholder="DeckMonitor Android";alias.value=settings.deviceName||"";
 alias.onchange=()=>{settings.deviceName=alias.value.trim();saveSettings();toast(t("다음 연결부터 PC에 표시됩니다","Shown on the PC from the next connection"))};
 search.placeholder=t("설정 검색","Search settings");search.ariaLabel=search.placeholder;
 const message=insert(scroll,'<p hidden class="sub">'+t("일치하는 설정이 없어요","No settings found")+'</p>');
 const copyLabel=t("연결 진단 정보 복사","Copy connection diagnostics");
 $("#copyError").textContent=copyLabel;
 $("#copyError").onclick=diagnostics.copy;
 button(devices,"copyConnection",copyLabel,diagnostics.copy);
 insert(devices,'<p class="sub"></p>').textContent=t("이번 실행의 최근 연결 기록만 복사합니다. IP, 기기 이름, 인증 정보는 제외하며 자동 전송하지 않습니다.","Copies recent events from this session only. No IP, device names or credentials. Nothing is sent automatically.");
 const labels={
  editMac:t("MAC 주소 변경 · 삭제","Edit or clear MAC address"),
  retryNow:t("지금 재시도","Retry now"),retryStop:t("재시도 중지","Stop retrying"),
  retrySave:t("연결 기록 다시 저장","Retry saving this PC")
 };
 for(const [id,label] of Object.entries(labels))$("#"+id).textContent=label;
 for(const id of ["retryNow","retryStop"])button($("#retryBar2"),id+"2",labels[id],()=>$("#"+id).click());
 const linkSource=insert(theme,'<p class="sub"></p>');
 const showSource=()=>linkSource.textContent=settings.followTheme?(pcColors?t("강조색 출처 · PC","Accent · PC"):t("PC 색상 대기 중 · 모바일 색상 사용","Using local color until the PC connects")):t("강조색 출처 · 모바일","Accent · Mobile");
 theme.addEventListener("input",showSource);theme.addEventListener("click",showSource);
 window.addEventListener("pc-color",showSource);showSource();
 const powerTools=group(t("PC 켜기 · 전원","Wake & power"),"power");
 const timerSettings=button(powerTools,"sleepSettings",t("취침 타이머","Sleep timer"),null);
 timerSettings.disabled=true;
 powerTools.append($("#wolBtn"),$("#editMac"),$("#power"),timerSettings,devices.querySelector("p.sub"));
 devices.append($("#unpairBtn"));
 const fold=card=>{
   const el=group(card.querySelector("h3").textContent,card===wallpaper?"gallery":"options");
   card.querySelector("h3").remove();el.append(...card.childNodes);card.remove();return el;
 };
 const wall=fold(wallpaper),general=fold(behavior);
 general.before(lang);
 const immediate=insert(scroll,'<div class="clockQuick"></div>');immediate.append($("#clockBtn"),clockStatus);
 const categories=[devices,theme,arrangement,wall,clock,immediate,general,lang,powerTools,profile,backup];
 if(window.mountFeedback){
   const contact=group(t("문의 및 피드백","Feedback"),"feedback");
   categories.push(contact);
   window.mountFeedback(contact,true,t);
 }
 if(window.mountUpdates&&native?.updateRequest){
   const card=group(t("업데이트","Updates"),"download");
   categories.push(card);
   const offline=document.createElement("details");
   offline.className="card glass prefs";offline.style.marginTop="14px";
   const summary=document.createElement("summary");
   summary.textContent=t("앱 업데이트","App updates");
   offline.append(summary);
   $("#demoBtn").after(offline);
   const panel=window.mountUpdates(card,{
     mobile:true,current:"0.6.0",t,notify:toast,
     badges:[summary,card.querySelector("summary"),$('[data-nav="settings"]')]
   });
   for(const view of [card,offline]){
     view.addEventListener("toggle",()=>{
       if(view.open){
         (view===card?offline:card).open=false;
         view.append(panel);
         if(view===offline)requestAnimationFrame(()=>view.scrollIntoView({block:"start"}));
       }else if(view===offline)card.append(panel);
     });
   }
 }
 scroll.append(...categories,message,$("#diag"));
 $("#addPcBtn").textContent=t("PC 추가 · QR 스캔","Add PC · QR scan");
 const jump=(card)=>{
   search.value="";search.oninput();
   if(card.tagName==="DETAILS")card.open=true;
   card.scrollIntoView({block:"start"});
 };
 for(const [el,ko,en] of [[devices,"연결","PC"],[theme,"스타일","Style"],[arrangement,"배치","Layout"],[wall,"배경","Wall"],[clock,"시계","Clock"],[backup,"백업","Backup"]]){
   const btn=document.createElement("button");btn.textContent=t(ko,en);btn.onclick=()=>jump(el);links.append(btn);
 }
 let previous=null;
 search.oninput=()=>{
   const q=search.value.toLowerCase().trim();
   if(q&&!previous)previous=categories.map(c=>c.open);
   let found=false;
   categories.forEach((card,i)=>{
     const extra=card.contains(document.querySelector(".dmUpdates"))?"버전 업데이트 다운로드 update version download github":card===devices?"qr 페어링 pairing 스캔 scan ip 포트 port":card===arrangement?"음량 volume":card===theme?"blur opacity 불투명도":card===powerTools?"wol 전원 wake 취침 타이머 예약 종료 절전 sleep timer shutdown":"";
     const matches=!q||extra.includes(q)||card.textContent.toLowerCase().includes(q);
     card.hidden=!matches;found||=matches;
     if(card.tagName==="DETAILS"&&previous)card.open=q?matches:previous[i];
   });
   if(!q)previous=null;
   message.hidden=found;scroll.scrollTop=0;
 };
 for(const [id,ko,en] of [["masterVol","전체 볼륨","Master volume"],["railVol","전체 볼륨","Master volume"],["edit","버튼 편집","Edit buttons"],["lock","잠금","Lock"],["rotate","회전","Rotate"],["playBtn","재생 또는 일시 정지","Play or pause"]])$("#"+id).ariaLabel=t(ko,en);
 for(const b of document.querySelectorAll("[data-media]"))b.ariaLabel=b.dataset.media.endsWith("prev")?t("이전 곡","Previous track"):t("다음 곡","Next track");
})();
