#[path="../../../src/companion.rs"] mod companion;
use serde_json::json;
use std::sync::atomic::{AtomicUsize, Ordering};
static MOCK_SHUTDOWNS: AtomicUsize = AtomicUsize::new(0);
fn main(){
    // The restart test runs both processes in one fresh, temporary directory.
    let persistent=std::env::args().any(|x|x=="--persist-fixture");
    let dir=if persistent{std::env::current_dir().unwrap().join("restart-fixture")}
        else{std::env::temp_dir().join(uuid::Uuid::new_v4().to_string())};
    let restoring=persistent && dir.join("companion.json").exists();
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("test.svg"),"<svg/>").unwrap();
    std::fs::write(dir.join("wall.txt"),dir.join("test.svg").to_str().unwrap()).unwrap();
    let mut hooks=companion::Hooks::default();
    // This test executable has no platform power module.
    hooks.power=|action|match action {
        "test-only"=>Ok(()),
        "shutdown"=>{MOCK_SHUTDOWNS.fetch_add(1,Ordering::SeqCst);Ok(())},
        _=>Err("mock".into()),
    };
    hooks.foreground=||"sample".into();
    hooks.audio_master_set=|v,_|Ok(json!({"master":v.unwrap() as f64/100.}));
    companion::init(dir.clone(),"Test".into(),hooks);
    companion::publish(json!({"folders":[{"name":"기본","buttons":[{"id":"기본:0:steam","label":"스팀"}]}]}),json!(null),
        [("기본:0:steam".to_string(),json!({"action":"steam"}))].into());
    let legacy=std::env::args().any(|x|x=="--legacy");
    let status=if restoring {companion::status()} else{companion::set_enabled(true,Some(47899),legacy)};
    assert_eq!(status["running"],true,"{status}");
    let qr=companion::pairing_start().unwrap();
    if std::env::args().any(|x|x=="--qr"){println!("{qr}");}else{println!("{}",qr["payload"]);}
    let mut line=String::new();
    while std::io::stdin().read_line(&mut line).unwrap()>0{
        if line.trim()=="stop"{break}
        if line.trim()=="toggle"{
            companion::set_enabled(false,None,false);
            let result=companion::set_enabled(true,Some(47899),legacy);
            assert_eq!(result["running"],true);
            println!("toggled");line.clear();continue
        }
        if line.trim()=="another"{
            println!("{}",companion::pairing_start().unwrap()["payload"]);line.clear();continue
        }
        if line.trim()=="events"{
            println!("{}",companion::status()["events"]);line.clear();continue
        }
        if line.trim()=="solid"{
            companion::publish(json!(null),json!({"wall":{"kind":"solid","color":"#294762"}}),Default::default());
            println!("solid");line.clear();continue
        }
        if line.trim()=="shutdown-count" {
            println!("{}",MOCK_SHUTDOWNS.load(Ordering::SeqCst));line.clear();continue
        }
        if line.trim()=="timer" {
            println!("{}",companion::timer::status());line.clear();continue
        }
        if line.trim()=="try-exit" {
            let ok=companion::timer::prepare_exit();
            if ok {companion::timer::abort_exit();}
            println!("{ok}");line.clear();continue
        }
        if let Some(id)=line.trim().strip_prefix("ungrant "){
            companion::permissions(id,false,true);
            println!("removed");line.clear();continue
        }
        if let Some(id)=line.trim().strip_prefix("grant "){
            companion::permissions(id,true,true);
            println!("granted");line.clear();continue
        }
        companion::device_revoke(line.trim());
        println!("revoked");line.clear();
    }
    if persistent{return}
    companion::set_enabled(false,None,false);
    std::fs::remove_dir_all(dir).unwrap();
}

#[cfg(test)]
#[path="../../../src/update_core.rs"]
mod update_core;

#[cfg(test)]
#[path="../../../src/firewall_rule.rs"]
mod firewall_rule;
