// Companion Server (0.19.1): lets the mobile app act as a wireless deck.
// Protocol v1 JSON over WebSocket, compatible with deckmonitor-mobile.
// Security model: LAN-only peers, per-device tokens issued through a
// short-lived QR pairing code, and button execution by ID only — the
// phone never sends paths or commands, the PC decides what an ID does.
#[path="companion_transport.rs"]
mod transport;
#[path="sleep_timer.rs"]
pub mod timer;
use transport::Transport;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{IpAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub struct Hooks {
    pub execute: fn(&Value) -> Result<(), String>,
    pub audio_snapshot: fn() -> Value,
    pub audio_master_set: fn(Option<u8>, Option<bool>) -> Result<Value, String>,
    pub audio_app_set: fn(&str, u8) -> Result<(), String>,
    pub audio_output_set: fn(&str) -> Result<(), String>,
    pub media_snapshot: fn() -> Value,
    pub media_control: fn(&str) -> Result<(), String>,
    pub timer_changed: fn(Value),
    pub power:fn(&str)->Result<(),String>, pub foreground:fn()->String,
    pub sensors: fn() -> Value,
}
fn stub_ok(_: &Value) -> Result<(), String> { Ok(()) }
fn stub_val() -> Value { json!({}) }
impl Default for Hooks {
    fn default() -> Self {
        Self { execute: stub_ok, audio_snapshot: stub_val,
            audio_master_set: |_, _| Ok(json!({})), audio_app_set: |_, _| Ok(()),
            audio_output_set: |_| Ok(()), media_snapshot: stub_val,
            media_control: |_| Ok(()), timer_changed: |_| {}, power: |_| Err("disabled".into()), foreground:String::new, sensors: stub_val }
    }
}

struct Inner {
    dir: PathBuf,
    hooks: Hooks,
    timer: timer::Timer,
    enabled: bool,
    port: u16,
    pc_id: String,
    pc_name: String,
    devices: Vec<Value>, // {id,name,hash,created,lastSeen}
    pairing: Option<(String, Instant)>,
    deck: Value,
    theme: Value,
    actions: HashMap<String, Value>,
    listener: Option<TcpListener>,
    running: bool,
    legacy: bool, pin: Option<String>, generation:u64,
    error: Option<String>,
    clients: HashMap<String, (uuid::Uuid,Sender<String>)>,
    mdns: Option<mdns_sd::ServiceDaemon>,
    advertised: Vec<String>, config_ready: bool,
}
// Only fixed event codes and relative time, never peer addresses, credentials
// or OS error messages. Keep one small buffer in memory for the support view.
static EVENTS: OnceLock<Mutex<std::collections::VecDeque<(Instant,&'static str)>>> = OnceLock::new();
fn connection_event(code:&'static str) {
    let mut events=EVENTS.get_or_init(Default::default).lock().unwrap();
    if events.len()>=12 {events.pop_front();}
    events.push_back((Instant::now(),code));
}
fn recent_events()->Vec<Value>{
    EVENTS.get_or_init(Default::default).lock().unwrap().iter()
        .map(|(at,code)|json!({"seconds":at.elapsed().as_secs(),"event":code})).collect()
}
static STATE: OnceLock<Mutex<Inner>> = OnceLock::new();
fn state() -> &'static Mutex<Inner> {
    STATE.get_or_init(||Mutex::new(initial_state()))
}
fn initial_state()->Inner {
    Inner {
        dir: PathBuf::new(), hooks: Hooks::default(), timer: Default::default(), enabled: false, port: 47821,
        pc_id: String::new(), pc_name: "DeckMonitor PC".into(), devices: vec![],
        pairing: None, deck: default_deck(), theme: default_theme(),
        actions: HashMap::new(), listener:None, running: false, legacy:false, pin:None,generation:0,error: None,
        clients: HashMap::new(), mdns: None, advertised: vec![], config_ready:false,
    }
}
fn now_ms() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }
fn hash(s: &str) -> String { format!("{:x}", Sha256::digest(s.as_bytes())) }
fn default_theme() -> Value {
    json!({"revision":1,"wall":{"kind":"pending"},"name":"물빛","colors":{"accent":"#63e6d8","accent2":"#57b8ff"}})
}
fn default_deck() -> Value {
    let btn = |id: &str, label: &str, icon: &str| json!({"id":id,"label":label,"icon":icon,"kind":"launch"});
    json!({"revision":1,"folders":[
        {"id":"basic","name":"기본","buttons":[
            btn("steam","스팀","🎮"),btn("discord","디스코드","💬"),btn("youtube","유튜브","▶️"),
            btn("down","볼륨-","🔉"),btn("up","볼륨+","🔊"),btn("files","파일","📁"),
            btn("prev","이전 곡","⏮"),btn("play","재생 / 정지","⏯"),btn("next","다음 곡","⏭"),
            btn("mute","음소거","🔇"),btn("sound","소리 설정","🎚"),btn("calc","계산기","🧮")]},
        {"id":"system","name":"시스템","buttons":[
            {"id":"s_cpu","label":"CPU 사용률","icon":"🧠","kind":"sensor","sensor":"cpu.usage"},
            {"id":"s_gpu","label":"GPU 사용률","icon":"🎛","kind":"sensor","sensor":"gpu.usage"},
            {"id":"s_ram","label":"RAM 사용률","icon":"💾","kind":"sensor","sensor":"ram.usage"}]}]})
}

fn config_path(dir: &PathBuf) -> PathBuf { dir.join("companion.json") }
fn persist(inner: &Inner) -> std::io::Result<()> {
    if inner.dir.as_os_str().is_empty() { return Ok(()); }
    std::fs::create_dir_all(&inner.dir)?;
    let data = json!({"enabled":inner.enabled && !inner.legacy,"port":inner.port,"pcId":inner.pc_id,
        "pcName":inner.pc_name,"devices":inner.devices});
    let tmp=inner.dir.join(format!("companion-{}.tmp",uuid::Uuid::new_v4()));
    let result=(|| {
        let mut out=std::fs::OpenOptions::new().create_new(true).write(true).open(&tmp)?;
        out.write_all(data.to_string().as_bytes())?;
        out.sync_all()?;
        drop(out);
        std::fs::rename(&tmp,config_path(&inner.dir))
    })();
    if result.is_err(){let _=std::fs::remove_file(tmp);}
    result
}
fn save(inner:&mut Inner)->bool {
    if !inner.config_ready{return false}
    if persist(inner).is_ok(){
        if inner.error.as_deref().is_some_and(|e|e.starts_with("연결 설정 저장 실패")){inner.error=None}
        return true
    }
    // If replacement failed (e.g. full volume), quarantine an older grant
    // whenever the directory still permits a rename.
    let _=std::fs::rename(config_path(&inner.dir),inner.dir.join("companion.failed"));
    inner.timer.invalidate(None);
    inner.listener=None;
    inner.running=false;
    inner.enabled=false;
    inner.pairing=None;
    inner.generation+=1;
    inner.clients.clear();
    stop_mdns(inner);
    connection_event("SAVE_FAILED");
    inner.error=Some("연결 설정 저장 실패 · 서버를 중지했습니다. 저장 공간과 권한을 확인한 뒤 재시작 전에 다시 저장하세요.".into());
    false
}

fn valid_pc_id(id:&str)->bool {id.starts_with("pc_") && id.len()>=11 && id.is_ascii()}

pub fn init(dir: PathBuf, pc_name: String, hooks: Hooks) {
    let mut inner = state().lock().unwrap();
    inner.dir = dir; inner.hooks = hooks;
    if !pc_name.is_empty() { inner.pc_name = pc_name; }
    let config=config_path(&inner.dir);
    if config.try_exists().unwrap_or(true) {
        let Ok(raw)=std::fs::read_to_string(&config) else {inner.error=Some("연결 설정 읽기 실패".into());return};
        if let Some(v) = serde_json::from_str::<Value>(&raw).ok().filter(|v|
            v["devices"].is_array() && v["enabled"].is_boolean() &&
            v["port"].as_u64().is_some_and(|p| (1024..=65535).contains(&p)) &&
            v["pcId"].as_str().is_some_and(valid_pc_id)) {
            inner.enabled = v["enabled"].as_bool().unwrap_or(false);
            inner.port = v["port"].as_u64().unwrap_or(47821) as u16;
            inner.pc_id = v["pcId"].as_str().unwrap_or_default().into();
            if let Some(n) = v["pcName"].as_str() { if !n.is_empty() { inner.pc_name = n.into(); } }
            inner.devices = v["devices"].as_array().cloned().unwrap_or_default();
        } else {inner.error=Some("연결 설정 파일을 확인하세요".into());return}
    }
    inner.config_ready=true;
    if !valid_pc_id(&inner.pc_id) { inner.pc_id = format!("pc_{}", uuid::Uuid::new_v4().simple()); }
    save(&mut inner);
    if inner.enabled { start_locked(&mut inner); }
}

pub fn status() -> Value {
    let inner = state().lock().unwrap();
    json!({"mdns":inner.mdns.is_some(),"events":recent_events(),"version":env!("CARGO_PKG_VERSION"),
        "configReady":inner.config_ready,"enabled":inner.enabled,"running":inner.running,"legacy":inner.legacy,"pairing":inner.pairing.as_ref().is_some_and(|(_,t)|*t>Instant::now()),"port":inner.port,
        "pcId":inner.pc_id,"pcName":inner.pc_name,"error":inner.error,
        "hosts":lan_hosts(),"connected":inner.clients.len(),
        "devices":inner.devices.iter().map(|d| json!({"id":d["id"],"name":d["name"],
            "secure":d["legacy"]==false,"power":d["power"],"foreground":d["foreground"],"created":d["created"],"lastSeen":d["lastSeen"],
            "connected":inner.clients.contains_key(d["id"].as_str().unwrap_or(""))})).collect::<Vec<_>>()})
}

pub fn set_enabled(enabled: bool, port: Option<u16>, legacy:bool) -> Value {
    let mut inner = state().lock().unwrap();
    if !inner.config_ready {drop(inner);return status()}
    if !inner.running && enabled { inner.pin=None;inner.legacy=legacy; if let Some(p) = port { if p >= 1024 { inner.port = p; } } }
    inner.enabled = enabled;
    if enabled && !inner.running { start_locked(&mut inner);inner.enabled=inner.running; }
    if !enabled { inner.timer.invalidate(None); inner.listener=None; inner.generation+=1; inner.pin=None; inner.pairing=None;inner.error=None;inner.legacy=false; inner.running = false; stop_mdns(&mut inner); inner.clients.clear(); }
    save(&mut inner);
    drop(inner);
    status()
}

pub fn publish(deck: Value, theme: Value, actions: HashMap<String, Value>) {
    let senders: Vec<Sender<String>>;
    let (deck_msg, theme_msg);
    {
        let mut inner = state().lock().unwrap();
        if !deck.is_null() { inner.deck = deck; }
        if !theme.is_null() { inner.theme = theme; }
        else if inner.theme["wall"]["kind"]=="pending"{inner.theme["wall"]=json!({"kind":"file"});}
        inner.actions = actions;
        deck_msg = msg("deck.changed", inner.deck.clone());
        theme_msg = msg("theme.changed", inner.theme.clone());
        senders = inner.clients.values().map(|(_,tx)|tx.clone()).collect();
    }
    for s in senders { let _ = s.send(deck_msg.clone()); let _ = s.send(theme_msg.clone()); }
}

pub fn pairing_start() -> Result<Value, String> {
    let mut inner = state().lock().unwrap();
    if !inner.running { return Err("모바일 연결 서버가 꺼져 있어요. 먼저 켜 주세요.".into()); }
    let hosts=lan_hosts();
    if hosts.is_empty(){return Err("연결 가능한 사설 IPv4 주소가 없어요. 네트워크를 확인하세요.".into());}
    let code = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    inner.pairing = Some((code.clone(), Instant::now() + Duration::from_secs(120)));
    let payload = json!({"type":"deckmonitor-pairing","version":1,"pcId":inner.pc_id,
        "name":inner.pc_name,"hosts":hosts,"port":inner.port,"pairingCode":code,"tlsSha256":inner.pin});
    let text = payload.to_string();
    let qr = qrcode::QrCode::new(text.as_bytes()).map_err(|e| e.to_string())?;
    let rows: Vec<String> = qr.to_colors().chunks(qr.width()).map(|row|
        row.iter().map(|c| if *c == qrcode::Color::Dark { '1' } else { '0' }).collect()).collect();
    Ok(json!({"payload":payload,"qrRows":rows,"expiresInSec":120}))
}

pub fn permissions(id:&str,power:bool,foreground:bool) {
    let mut inner=state().lock().unwrap();
    if let Some(d)=inner.devices.iter_mut().find(|d|d["id"]==id && d["legacy"]==false){
        d["power"]=json!(power);
        d["foreground"]=json!(foreground);
        if !power { inner.timer.invalidate(Some(id)); }
        save(&mut inner);
    }
}
fn allowed(inner:&Inner,id:&str,key:&str)->bool{
    !inner.legacy && inner.devices.iter().any(|d|d["id"]==id && d["legacy"]==false && d[key]==true)
}
pub fn device_revoke(id: &str) -> Value {
    let mut inner = state().lock().unwrap();
    inner.devices.retain(|d| d["id"].as_str() != Some(id));
    inner.clients.remove(id);
    inner.timer.invalidate(Some(id));
    save(&mut inner);
    drop(inner);
    status()
}

fn lan_hosts() -> Vec<String> {
    // UDP connect trick to learn the primary LAN address without sending.
    let mut hosts = vec![];
    if let Ok(sock) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() { hosts.push(addr.ip().to_string()); }
        }
    }
    if let Ok(interfaces)=if_addrs::get_if_addrs(){
        for iface in interfaces{
            let ip=iface.ip();
            if ip.is_ipv4() && is_lan(ip) && !ip.is_loopback() && !hosts.contains(&ip.to_string()){
                hosts.push(ip.to_string());
            }
        }
    }
    hosts.retain(|h|h.parse().is_ok_and(is_lan));
    hosts
}
fn is_lan(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_private() || v4.is_loopback() || v4.is_link_local(),
        IpAddr::V6(v6) => v6.is_loopback() || (v6.segments()[0] & 0xffc0) == 0xfe80,
    }
}

fn start_locked(inner: &mut Inner) {
    if !inner.config_ready || !valid_pc_id(&inner.pc_id){return}
    let config=if inner.legacy {None} else {
        match transport::identity(&inner.dir) {
            Ok((cfg,pin))=>{inner.pin=Some(pin);Some(cfg)}
            Err(e)=>{connection_event("TLS_SETUP_FAILED");inner.error=Some(format!("TLS 인증서 오류: {e}"));return}
        }
    };
    match TcpListener::bind(("0.0.0.0", inner.port)) {
        Ok(listener) => {
            inner.running = true; inner.error = None;
            if listener.set_nonblocking(true).is_err(){
                inner.running=false;
                inner.error=Some("PC 서버 초기화에 실패했어요.".to_owned());
                connection_event("SOCKET_SETUP_FAILED");return
            }
            connection_event("LISTENING");
            // Closing the server drops the socket synchronously, so switching
            // off and back on need not wait for a sleeping worker to exit.
            inner.listener=Some(listener);
            let generation=inner.generation; std::thread::spawn(move || accept_loop(config,generation));
            start_mdns(inner,lan_hosts());
        }
        Err(e) => {
            inner.running = false;
            connection_event("BIND_FAILED");
            inner.error = Some(format!("포트 {}를 열 수 없어요: {e}", inner.port));
        }
    }
}
fn start_mdns(inner: &mut Inner, hosts:Vec<String>) {
    stop_mdns(inner);
    inner.advertised=hosts;
    if inner.advertised.is_empty(){return}
    if let Ok(daemon) = mdns_sd::ServiceDaemon::new() {
        let props = [("v", "1"), ("name", inner.pc_name.as_str()), ("id", inner.pc_id.as_str()), ("pairing", "qr")];
        if let Ok(info) = mdns_sd::ServiceInfo::new(
            "_deckmonitor._tcp.local.", &format!("DeckMonitor-{}", &inner.pc_id[3..11]),
            &format!("{}.local.", inner.pc_id.replace('_',"-")), inner.advertised.as_slice(), inner.port, &props[..]) {
            if daemon.register(info).is_ok(){
                inner.mdns = Some(daemon);return
            }
        }
        let _=daemon.shutdown();
    }
    connection_event("DISCOVERY_FAILED");
}
fn stop_mdns(inner: &mut Inner) {
    if let Some(daemon) = inner.mdns.take() { let _ = daemon.shutdown(); }
}

fn accept_loop(config:Option<transport::Config>, generation:u64) {
    let mut next_refresh=Instant::now()+Duration::from_secs(10);
    loop {
        if Instant::now()>=next_refresh {
            next_refresh=Instant::now()+Duration::from_secs(10);
            let hosts=lan_hosts();
            let mut inner=state().lock().unwrap();
            if !inner.running || inner.generation!=generation{return}
            if hosts!=inner.advertised || (inner.mdns.is_none()&&!hosts.is_empty()){
                start_mdns(&mut inner,hosts);
            }
        }
        let accepted={
            let inner = state().lock().unwrap();
            if !inner.running || inner.generation!=generation { return; }
            let Some(listener)=&inner.listener else{return};
            listener.accept() // nonblocking; release the lock before handling or sleeping
        };
        match accepted {
            Ok((stream, peer)) => {
                if !is_lan(peer.ip()) { continue; }
                if config.is_none() && state().lock().unwrap().generation!=generation{return;}
                let cfg=config.clone();std::thread::spawn(move || handle_conn(stream,cfg,generation));
            }
            Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(150));
            }
            Err(_) => std::thread::sleep(Duration::from_millis(300)),
        }
    }
}

fn msg(type_: &str, payload: Value) -> String {
    json!({"v":1,"id":"srv","type":type_,"ts":now_ms(),"payload":payload}).to_string()
}
fn ack(id: &str, ok: bool, error: Option<&str>) -> String {
    let mut p = json!({"ok":ok});
    if let Some(e) = error { p["message"] = json!(e); }
    json!({"v":1,"id":id,"type":if ok {"ack"} else {"error"},"ts":now_ms(),"payload":p}).to_string()
}

fn wall_info(dir:&PathBuf)->Value {
    let wall=state().lock().unwrap().theme["wall"].clone();
    if wall["kind"]=="solid" {return wall}
    if wall["kind"]=="pending"{return json!({"kind":"none"})}
    background_meta(dir).map(|(_,m)|m).unwrap_or_else(||json!({"kind":"none"}))
}

fn background_meta(dir: &PathBuf) -> Option<(PathBuf, Value)> {
    if matches!(state().lock().unwrap().theme["wall"]["kind"].as_str(),Some("pending"|"solid")) {return None}
    let raw = std::fs::read_to_string(dir.join("wall.txt")).ok()?;
    let path = PathBuf::from(raw.trim());
    let meta = std::fs::metadata(&path).ok()?;
    if !meta.is_file() { return None; }
    let ext = path.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
    let (kind, mime) = match ext.as_str() {
        "mp4" => ("video", "video/mp4"), "webm" => ("video", "video/webm"),
        "gif" => ("image", "image/gif"), "png" => ("image", "image/png"),
        "jpg" | "jpeg" => ("image", "image/jpeg"), "webp" => ("image", "image/webp"),
        "svg" => ("image", "image/svg+xml"),
        _ => return None,
    };
    let revision = meta.modified().ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(1);
    static CACHE:OnceLock<Mutex<Option<(PathBuf,u64,SystemTime,String)>>> = OnceLock::new();
    let mut cache=CACHE.get_or_init(||Mutex::new(None)).lock().ok()?;
    let modified=meta.modified().ok()?;
    let sha=match cache.as_ref(){
        Some((p,n,t,hash)) if p==&path && *n==meta.len() && *t==modified=>hash.clone(),
        _=>{
            let mut digest=Sha256::new();
            std::io::copy(&mut std::fs::File::open(&path).ok()?,&mut digest).ok()?;
            let after=std::fs::metadata(&path).ok()?;
            if after.modified().ok()?!=modified || after.len()!=meta.len(){return None}
            let hash=format!("{:x}",digest.finalize());
            *cache=Some((path.clone(),meta.len(),modified,hash.clone()));
            hash
        }
    };
    Some((path.clone(), json!({"revision":revision,"kind":kind,
        "fileName":path.file_name().unwrap_or_default().to_string_lossy(),
        "mimeType":mime,"sizeBytes":meta.len(),"sha256":sha})))
}

fn auth_device(token: &str) -> Option<String> {
    if token.is_empty() { return None; }
    let h = hash(token);
    let inner = state().lock().unwrap();
    inner.devices.iter().find(|d| d["legacy"].as_bool().unwrap_or(true)==inner.legacy && d["hash"].as_str() == Some(&h))
        .and_then(|d| d["id"].as_str().map(String::from))
}

fn handle_conn(raw: TcpStream,config:Option<transport::Config>,generation:u64) {
    // On Windows an accepted socket can inherit nonblocking mode from
    // the listener. TLS and HTTP here require blocking I/O with deadlines.
    if raw.set_nonblocking(false).is_err()
        || raw.set_read_timeout(Some(Duration::from_secs(10))).is_err()
        || raw.set_write_timeout(Some(Duration::from_secs(10))).is_err() {
        return;
    }
    let Ok(control)=raw.try_clone() else{return};
    let Ok((mut stream,head))=Transport::open(raw,config) else{
        connection_event("HANDSHAKE_FAILED");return
    };
    if state().lock().unwrap().generation!=generation{return}
    if head.starts_with("GET /ws/v1 ") && head.to_ascii_lowercase().contains("upgrade: websocket") {
        connection_event("WS_OPEN");
        handle_ws(stream,control,generation);
    } else if head.starts_with("GET /api/v1/background/file") {
        serve_background(&mut stream, &head);
    } else if head.starts_with("GET /api/v1/background") {
        serve_json(&mut stream, &head, true);
    } else if head.starts_with("GET /api/v1/health") {
        serve_json(&mut stream, &head, false);
    } else {
        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
    }
}

fn request_token(head: &str) -> String {
    for line in head.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("authorization:") {
            if let Some(t) = line.split_whitespace().nth(2) { return t.trim().into(); }
        }
    }
    String::new()
}
fn serve_json(stream: &mut Transport, head: &str, background: bool) {

    if auth_device(&request_token(head)).is_none() {
        let _ = stream.write_all(b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
        return;
    }
    let body = if background {
        let dir = state().lock().unwrap().dir.clone();
        wall_info(&dir)
    } else {
        let inner = state().lock().unwrap();
        json!({"ok":true,"name":inner.pc_name,"pcId":inner.pc_id,"protocol":1})
    }.to_string();
    let _ = stream.write_all(format!(
        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\n\r\n{}",
        body.len(), body).as_bytes());
}
fn serve_background(stream: &mut Transport, head: &str) {
    let head = head.to_string();

    if auth_device(&request_token(&head)).is_none() {
        let _ = stream.write_all(b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
        return;
    }
    let dir = state().lock().unwrap().dir.clone();
    let Some((path, meta)) = background_meta(&dir) else {
        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
        return;
    };
    use std::io::{Seek,SeekFrom};let Ok(mut data)=std::fs::File::open(&path) else{return};
    let total=meta["sizeBytes"].as_u64().unwrap_or(0) as usize;
    let mut start = 0usize;
    let mut end = total.saturating_sub(1);
    for line in head.lines() {
        if line.to_ascii_lowercase().starts_with("range:") {
            if let Some(spec) = line.split('=').nth(1) {
                let mut it = spec.trim().split('-');
                if let Some(s) = it.next().and_then(|v| v.parse::<usize>().ok()) { start = s.min(total); }
                if let Some(e) = it.next().and_then(|v| v.parse::<usize>().ok()) { end = e.min(total.saturating_sub(1)); }
            }
        }
    }
    if start > end && total > 0 {
        let _ = stream.write_all(b"HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\n\r\n");
        return;
    }
    let length=if total==0{0}else{end-start+1};
    let status = if start == 0 && end + 1 == total { "200 OK" } else { "206 Partial Content" };
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {}\r\nContent-Length: {}\r\nAccept-Ranges: bytes\r\nContent-Range: bytes {}-{}/{}\r\nAccess-Control-Allow-Origin: *\r\n\r\n",
        meta["mimeType"].as_str().unwrap_or("application/octet-stream"), length, start, end, total);
    let _ = stream.write_all(header.as_bytes());
    if data.seek(SeekFrom::Start(start as u64)).is_ok(){let _=std::io::copy(&mut data.take(length as u64),stream);}
}

fn handle_ws(stream: Transport,control:TcpStream,generation:u64) {
    let mut ws = match tungstenite::accept_with_config(stream,Some(tungstenite::protocol::WebSocketConfig::default().max_message_size(Some(65536)).max_frame_size(Some(65536)))) { Ok(ws) => ws, Err(_) => return };
    let _ = control.set_read_timeout(Some(Duration::from_secs(10)));
    // First message must authenticate or pair.
    let first = loop {
        match ws.read() {
            Ok(tungstenite::Message::Text(t)) => break t.to_string(),
            Ok(tungstenite::Message::Ping(p)) => { let _ = ws.send(tungstenite::Message::Pong(p)); }
            _ => return,
        }
    };
    let Ok(m) = serde_json::from_str::<Value>(&first) else { return };
    if state().lock().unwrap().generation!=generation{return}
    let payload = m["payload"].clone();
    let mut paired_token: Option<String> = None;
    let device_id = if m["type"] == "auth" {
        match auth_device(payload["token"].as_str().unwrap_or("")) {
            Some(id) => id,
            None => {
                // Pairing: QR code presented as pairingCode (or legacy token field).
                let code = payload["pairingCode"].as_str()
                    .unwrap_or_else(|| payload["token"].as_str().unwrap_or(""));
                match try_pair(code, payload["deviceName"].as_str().unwrap_or("모바일")) {
                    Some((id, token)) => { paired_token = Some(token); id }
                    None => {
                        connection_event("AUTH_DENIED");
                        let _ = ws.send(tungstenite::Message::Text(
                            ack(m["id"].as_str().unwrap_or(""), false,
                                Some("인증에 실패했어요. PC에서 QR을 다시 만들어 페어링해 주세요.")).into()));
                        return;
                    }
                }
            }
        }
    } else { return };
    {
        let mut inner = state().lock().unwrap();
        for d in inner.devices.iter_mut() {
            if d["id"].as_str() == Some(&device_id) {
                d["lastSeen"] = json!(now_ms());
                if let Some(name)=payload["deviceName"].as_str().map(str::trim).filter(|s|!s.is_empty()){
                    d["name"]=json!(name.chars().take(32).collect::<String>());
                }
            }
        }
        save(&mut inner);
    }
    let session=uuid::Uuid::new_v4(); let (tx, rx) = channel::<String>();
    {
        let mut inner = state().lock().unwrap();
        if !inner.running || inner.generation!=generation || !inner.devices.iter().any(|d|d["id"]==device_id){return}
        inner.clients.insert(device_id.clone(), (session,tx.clone()));
    }
    let _ = control.set_read_timeout(Some(Duration::from_millis(200)));
    connection_event(if paired_token.is_some(){"PAIRED"}else{"RECONNECTED"});
    // Snapshots
    let (hello, deck, theme, dir) = {
        let inner = state().lock().unwrap();
        (json!({"name":inner.pc_name,"pcId":inner.pc_id,"appVersion":env!("CARGO_PKG_VERSION"),"protocol":1,"viewUpdates":true,"sleepTimer":!inner.legacy}),
         inner.deck.clone(), inner.theme.clone(),
         inner.dir.clone())
    };
    let send = |ws: &mut tungstenite::WebSocket<Transport>, text: String| -> bool {
        ws.send(tungstenite::Message::Text(text.into())).is_ok()
    };
    if let Some(token) = paired_token {
        if !send(&mut ws, msg("paired", json!({"token":token,"deviceId":device_id}))) { cleanup(&device_id,session); return; }
    }
    let hooks_audio = { state().lock().unwrap().hooks.audio_snapshot };
    let hooks_media = { state().lock().unwrap().hooks.media_snapshot };
    let hooks_sensors = { state().lock().unwrap().hooks.sensors };
    for text in [msg("hello", hello), msg("deck.snapshot", deck), msg("theme.snapshot", theme),
                 msg("audio.snapshot", hooks_audio()), msg("media.snapshot", hooks_media())] {
        if !send(&mut ws, text) { cleanup(&device_id,session); return; }
    }
    // Hashing a large video must not hold up the control loop.
    let (wall_tx,wall_rx)=std::sync::mpsc::sync_channel::<()>(1);
    let _=wall_tx.try_send(());
    std::thread::spawn(move||{
        while wall_rx.recv().is_ok(){
            let bg=wall_info(&dir);
            if tx.send(msg("background.changed",bg)).is_err(){break}
        }
    });
    static SAMPLES:OnceLock<Mutex<Option<(Instant,Value)>>> = OnceLock::new();
    let mut last_sensors = Instant::now() - Duration::from_secs(2);
    let mut last_state = Instant::now();
    let mut view=String::from("active");
    let mut current_wall=state().lock().unwrap().theme["wall"].clone();
    loop {
        {
            let inner = state().lock().unwrap();
            if !inner.running || inner.clients.get(&device_id).map(|x|x.0)!=Some(session) { break; }
            if inner.theme["wall"]!=current_wall {
                current_wall=inner.theme["wall"].clone();
                let _=wall_tx.try_send(());
            }
        }
        while let Ok(text) = rx.try_recv() {
            if !send(&mut ws, text) { cleanup(&device_id,session); return; }
        }
        if view!="hidden" && last_sensors.elapsed() >= Duration::from_secs(if view=="clock"{3}else{1}) {
            last_sensors = Instant::now();
            let mut sample={
                let mut cache=SAMPLES.get_or_init(||Mutex::new(None)).lock().unwrap();
                match cache.as_ref(){
                    Some((t,v)) if t.elapsed()<Duration::from_millis(850)=>v.clone(),
                    _=>{let fresh=hooks_sensors();*cache=Some((Instant::now(),fresh.clone()));fresh}
                }
            };
            let (power,foreground,query)={
                let i=state().lock().unwrap();
                let power=allowed(&i,&device_id,"power");
                if power { sample["sleepTimer"]=i.timer.snapshot(Some(&device_id)); }
                (power,allowed(&i,&device_id,"foreground"),i.hooks.foreground)
            };
            sample["powerAllowed"]=json!(power);
            if foreground {sample["foreground"]=json!(query());}
            if !send(&mut ws, msg("sensors.changed", sample)) { break; }
        }
        if view=="active" && last_state.elapsed() >= Duration::from_secs(5) {
            last_state = Instant::now();
            if !send(&mut ws, msg("audio.changed", hooks_audio())) { break; }
            if !send(&mut ws, msg("media.changed", hooks_media())) { break; }
        }
        match ws.read() {
            Ok(tungstenite::Message::Text(t)) => {
                if state().lock().unwrap().clients.get(&device_id).map(|x|x.0)!=Some(session){break;}
                if let Ok(m)=serde_json::from_str::<Value>(&t) {
                    if m["type"]=="client.view" {
                        view=match m["payload"]["view"].as_str(){Some("hidden")=>"hidden",Some("clock")=>"clock",_=>"active"}.into();
                        last_sensors=Instant::now()-Duration::from_secs(3);
                        last_state=Instant::now()-Duration::from_secs(5);
                        continue;
                    }
                }
                if let Some(reply) = handle_message(&t,&device_id,session,&wall_tx) {
                    if !send(&mut ws, reply) { break; }
                }
            }
            Ok(tungstenite::Message::Ping(p)) => { let _ = ws.send(tungstenite::Message::Pong(p)); }
            Ok(tungstenite::Message::Close(_)) => break,
            Ok(_) => {}
            Err(tungstenite::Error::Io(ref e))
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut => {}
            Err(_) => break,
        }
    }
    cleanup(&device_id,session);
}
fn cleanup(device_id:&str,session:uuid::Uuid){
    let mut inner=state().lock().unwrap();
    if inner.clients.get(device_id).map(|x|x.0)==Some(session){inner.clients.remove(device_id);connection_event("DISCONNECTED");}
}
fn try_pair(code: &str, device_name: &str) -> Option<(String, String)> {
    if code.is_empty() { return None; }
    let mut inner = state().lock().unwrap();
    let valid = matches!(&inner.pairing, Some((c, exp)) if c == code && Instant::now() < *exp);
    if !valid { return None; }
    inner.pairing = None; // one-time
    let id = format!("dev_{}", uuid::Uuid::new_v4().simple());
    let token = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let name: String = device_name.chars().take(40).collect();
    let legacy=inner.legacy;inner.devices.push(json!({"legacy":legacy,"id":id,"name":if name.is_empty() {"모바일".into()} else {name},
        "hash":hash(&token),"created":now_ms(),"lastSeen":now_ms()}));
    if !save(&mut inner){inner.devices.pop();return None}
    Some((id, token))
}

fn handle_message(text: &str,device:&str,session:uuid::Uuid,wall:&std::sync::mpsc::SyncSender<()>) -> Option<String> {
    let m: Value = serde_json::from_str(text).ok()?;
    let id = m["id"].as_str().unwrap_or("").to_string();
    let p = &m["payload"];
    let hooks = {
        let inner = state().lock().unwrap();
        (inner.hooks.execute, inner.hooks.audio_master_set, inner.hooks.audio_app_set,
         inner.hooks.audio_output_set, inner.hooks.media_control)
    };
    let result: Result<Option<String>, String> = (|| {
        match m["type"].as_str().unwrap_or("") {
            "button.press" => {
                let button_id = p["buttonId"].as_str().ok_or("buttonId가 없어요")?;
                let action = {
                    let inner = state().lock().unwrap();
                    inner.actions.get(button_id).cloned()
                }.ok_or("PC에 없는 버튼이에요")?;
                hooks.0(&action)?;
                Ok(None)
            }
            "audio.master.set" => {
                let level = p["level"].as_f64().map(|v| (v.clamp(0.0, 1.0) * 100.0).round() as u8);
                let muted = p["muted"].as_bool();
                let snap = hooks.1(level, muted)?;
                Ok(Some(json!({"v":1,"id":id,"type":"audio.changed","ts":now_ms(),"payload":snap}).to_string()))
            }
            "audio.app.set" => {
                let session = p["sessionId"].as_str().ok_or("sessionId가 없어요")?;
                let level = (p["level"].as_f64().unwrap_or(0.0).clamp(0.0, 1.0) * 100.0).round() as u8;
                hooks.2(session, level)?;
                Ok(None)
            }
            "audio.output.set" => {
                hooks.3(p["deviceId"].as_str().ok_or("deviceId가 없어요")?)?;
                Ok(None)
            }
            "media.playPause" => { hooks.4("play")?; Ok(None) }
            "media.next" => { hooks.4("next")?; Ok(None) }
            "media.prev" | "media.previous" => { hooks.4("prev")?; Ok(None) }
            "background.request" => {
                let _=wall.try_send(());
                Ok(None)
            }
            "power.timer" => {
                let result = timer::request(device, session, p)
                    .map(|state| json!({"ok":true,"state":state}))
                    .unwrap_or_else(|code| json!({"ok":false,"code":code}));
                Ok(Some(json!({"v":1,"type":"power.timer.result","id":id,"ts":now_ms(),"payload":result}).to_string()))
            }
            "power" => {
                timer::power(device,session,p["action"].as_str().unwrap_or(""))?;
                Ok(None)
            }
            "ping" => Ok(Some(msg("pong", json!({"stamp":p["stamp"].as_u64()})))),
            _ => Err("지원하지 않는 메시지예요".into()),
        }
    })();
    match result {
        Ok(extra) => {
            // ack first is not possible in one string; send extra, ack via outbox order is fine either way.
            Some(extra.unwrap_or_else(|| ack(&id, true, None)))
        }
        Err(e) => Some(ack(&id, false, Some(&e))),
    }
}

#[cfg(test)]
mod connection_tests {
    use super::*;
    #[test]
    fn unreadable_settings_cannot_start_or_overwrite(){
        let dir=std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir_all(&dir).unwrap();
        let file=config_path(&dir);
        std::fs::write(&file,"incomplete").unwrap();
        let mut i=initial_state();
        i.dir=dir.clone();
        start_locked(&mut i);
        assert!(!i.running && !save(&mut i));
        assert_eq!(std::fs::read_to_string(&file).unwrap(),"incomplete");
        std::fs::remove_file(file).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
    #[test]
    fn save_failure_stops_remote_control_and_allows_retry(){
        let dir=std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let mut i=initial_state();
        i.dir=dir.clone();
        i.config_ready=true;
        i.running=true;
        i.enabled=true;
        i.devices.push(json!({"id":"first"}));
        assert!(save(&mut i));
        i.devices.clear();
        i.dir=config_path(&dir); // a regular file cannot be a configuration directory
        assert!(!save(&mut i));
        assert!(!i.enabled && !i.running && i.error.is_some());
        i.dir=dir.clone();
        assert!(save(&mut i));
        let disk:Value=serde_json::from_slice(&std::fs::read(config_path(&dir)).unwrap()).unwrap();
        assert_eq!(disk["devices"],json!([]));
        assert_eq!(disk["enabled"],false);
        assert!(i.error.is_none());
        std::fs::remove_file(config_path(&dir)).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
    #[test]
    fn accepted_nonblocking_socket_waits_for_client() {
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();
        let mut client=TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        client.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let (server,_)=listener.accept().unwrap();
        // Model a nonblocking Winsock listener, even on Unix.
        server.set_nonblocking(true).unwrap();
        let worker=std::thread::spawn(move||handle_conn(server,None,0));
        std::thread::sleep(Duration::from_millis(200));
        client.write_all(b"GET /api/v1/health HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
        let mut response=String::new();
        client.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 401"));
        worker.join().unwrap();
    }
}
