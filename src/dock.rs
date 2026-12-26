#[link(name="user32")]
extern "system" {
    fn GetForegroundWindow()->isize;
    fn GetWindowThreadProcessId(window:isize,pid:*mut u32)->u32;
    fn LockWorkStation()->i32;
}
#[link(name="powrprof")]
extern "system" {fn SetSuspendState(hibernate:u8,force:u8,disable_wake:u8)->u8;}
#[repr(C)]
#[derive(Default)]
struct PowerStatus {ac:u8,flags:u8,percent:u8,saver:u8,remaining:u32,full:u32}
#[link(name="kernel32")]
extern "system" {fn GetSystemPowerStatus(status:*mut PowerStatus)->i32;}
pub fn battery()->Option<u8>{
    let mut s=PowerStatus::default();
    (unsafe{GetSystemPowerStatus(&mut s)}!=0 && s.flags&128==0 && s.percent<=100).then_some(s.percent)
}
pub fn foreground()->String{
    unsafe {
        let mut pid=0;
        GetWindowThreadProcessId(GetForegroundWindow(),&mut pid);
        if pid==0 { String::new() } else {crate::audio::process(pid)}
    }
}
pub fn power(action:&str)->Result<(),String>{
    use std::os::windows::process::CommandExt;
    let ok=match action {
        "lock"=>unsafe{LockWorkStation()!=0},
        "sleep"=>unsafe{SetSuspendState(0,0,0)!=0},
        "shutdown"|"restart"=>{
            let root=std::env::var_os("SystemRoot").ok_or("Windows 경로 오류")?;
            std::process::Command::new(std::path::PathBuf::from(root).join("System32/shutdown.exe"))
                .args([if action=="restart"{"/r"}else{"/s"},"/t","0"]).creation_flags(0x08000000)
                .status().map_err(|e|e.to_string())?.success()
        }
        _=>return Err("지원하지 않는 전원 동작".into())
    };
    if ok {Ok(())}else{Err("PC 전원 제어 실패".into())}
}
