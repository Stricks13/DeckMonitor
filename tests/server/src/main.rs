#[path="../../../src/companion.rs"] mod companion;
use serde_json::json;
fn main(){
    let dir=std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("test.svg"),"<svg/>").unwrap();
    std::fs::write(dir.join("wall.txt"),dir.join("test.svg").to_str().unwrap()).unwrap();
    let mut hooks=companion::Hooks::default();
    hooks.power=|action|if action=="test-only"{Ok(())}else{Err("mock".into())};
    hooks.foreground=||"sample".into();
    hooks.audio_master_set=|v,_|Ok(json!({"master":v.unwrap() as f64/100.}));
    companion::init(dir.clone(),"Test".into(),hooks);
    companion::publish(json!({"folders":[{"name":"기본","buttons":[{"id":"기본:0:steam","label":"스팀"}]}]}),json!(null),
        [("기본:0:steam".to_string(),json!({"action":"steam"}))].into());
    let legacy=std::env::args().any(|x|x=="--legacy");
    let status=companion::set_enabled(true,Some(47899),legacy);
    assert_eq!(status["running"],true,"{status}");
    let qr=companion::pairing_start().unwrap();
    if std::env::args().any(|x|x=="--qr"){println!("{qr}");}else{println!("{}",qr["payload"]);}
    let mut line=String::new();
    while std::io::stdin().read_line(&mut line).unwrap()>0{
        if line.trim()=="stop"{break}
        if line.trim()=="solid"{
            companion::publish(json!(null),json!({"wall":{"kind":"solid","color":"#294762"}}),Default::default());
            println!("solid");line.clear();continue
        }
        if let Some(id)=line.trim().strip_prefix("grant "){
            companion::permissions(id,true,true);
            println!("granted");line.clear();continue
        }
        companion::device_revoke(line.trim());
        println!("revoked");line.clear();
    }
    companion::set_enabled(false,None,false);
    std::fs::remove_dir_all(dir).unwrap();
}

#[cfg(test)]
#[path="../../../src/update_core.rs"]
mod update_core;
