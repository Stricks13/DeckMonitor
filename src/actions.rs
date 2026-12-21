
use std::process::Command;

#[link(name = "user32")]
extern "system" {
    fn keybd_event(bVk: u8, bScan: u8, dwFlags: u32, dwExtraInfo: usize);
}

const KEYDOWN: u32 = 0x0001;
const KEYUP: u32 = 0x0003;

fn media(vk: u8) -> Result<(), String> {
    unsafe {
        keybd_event(vk, 0, KEYDOWN, 0);
        keybd_event(vk, 0, KEYUP, 0);
    }
    Ok(())
}

pub fn run(id: &str) -> Result<(), String> {
    match id {
        "steam" => open("steam://open/main"),
        "discord" => open("discord://"),
        "youtube" => open("https://www.youtube.com"),
        "chatgpt" => open("https://chatgpt.com"),
        "codex" => Command::new("explorer.exe").arg(r"shell:AppsFolder\OpenAI.Codex_2p2nqsd0c76g0!App").spawn().map(|_|()).map_err(|e|e.to_string()),
        "strata" => open::that(std::path::PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("Microsoft/Windows/Start Menu/Programs/Strata.lnk")).map_err(|e|e.to_string()),
        "cpu"|"ram"=>Command::new(std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_default()).join("System32/Taskmgr.exe")).spawn().map(|_|()).map_err(|e|e.to_string()),
        "files" => Command::new("explorer.exe").spawn().map(|_|()).map_err(|e|e.to_string()),
        "calc"=>open("calculator:"),
        "sound"=>open("ms-settings:sound"),
        "up"=>media(0xaf),
        "down"=>media(0xae),
        "capture" => open("ms-screenclip:"),
        "mute" => media(0xad),
        "next" => media(0xB0),
        "prev" => media(0xB1),
        "play" => media(0xB3),
        _ => Err(format!("알 수 없는 액션: {}", id)),
    }
}

fn open(uri: &str) -> Result<(), String> {
    open::that(uri).map_err(|e| format!("열기 실패 ({}): {}", uri, e))
}
