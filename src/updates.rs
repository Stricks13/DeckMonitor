use crate::update_core::{self, Release, Result};
use serde_json::{json, Value};
use std::{
    ffi::c_void,
    fs,
    process::Command,
    ptr::{null, null_mut},
    sync::Mutex,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, WAIT_TIMEOUT},
    Networking::WinHttp::*,
    System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE},
};

const VERSION: &str = env!("CARGO_PKG_VERSION");
const RELEASES: &str = "https://github.com/Stricks13/DeckMonitor/releases/latest";

struct Internet(*mut c_void);
impl Internet {
    fn new(handle: *mut c_void) -> Result<Self> {
        if handle.is_null() {
            Err("network")
        } else {
            Ok(Self(handle))
        }
    }
}
impl Drop for Internet {
    fn drop(&mut self) {
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

// Only fixed hosts, system TLS validation and no redirects or login prompts.
fn get(host: &str, path: &str, limit: usize) -> Result<Vec<u8>> {
    let start = Instant::now();
    // Synchronous WinHTTP. Handles are scoped to this worker and all buffers
    // outlive their calls. Close children before their parent handles.
    unsafe {
        let session = Internet::new(WinHttpOpen(
            wide("DeckMonitor-Updater").as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        if WinHttpSetTimeouts(session.0, 8000, 10000, 15000, 20000) == 0 {
            return Err("network");
        }
        let conn = Internet::new(WinHttpConnect(session.0, wide(host).as_ptr(), 443, 0))?;
        let req = Internet::new(WinHttpOpenRequest(
            conn.0,
            wide("GET").as_ptr(),
            wide(path).as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        let policy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
        if WinHttpSetOption(
            req.0,
            WINHTTP_OPTION_REDIRECT_POLICY,
            (&policy as *const u32).cast(),
            4,
        ) == 0
            || WinHttpSendRequest(req.0, null(), 0, null(), 0, 0, 0) == 0
            || WinHttpReceiveResponse(req.0, null_mut()) == 0
        {
            return Err("network");
        }
        let mut code = 0u32;
        let mut length = 4;
        if WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&mut code as *mut u32).cast(),
            &mut length,
            null_mut(),
        ) == 0
            || code != 200
        {
            return Err(if code == 403 || code == 429 {
                "rate"
            } else {
                "network"
            });
        }
        let mut result = Vec::new();
        let mut buf = [0u8; 32768];
        loop {
            let mut n = 0;
            if start.elapsed() > Duration::from_secs(180)
                || WinHttpReadData(req.0, buf.as_mut_ptr().cast(), buf.len() as u32, &mut n) == 0
            {
                return Err("network");
            }
            if n == 0 {
                break;
            }
            if result.len() + n as usize > limit {
                return Err("integrity");
            }
            result.extend_from_slice(&buf[..n as usize]);
        }
        Ok(result)
    }
}

#[derive(Default)]
struct State {
    offer: Option<Release>,
    // Only verified code is staged, in this process, never a path from the WebView.
    ready: Option<Vec<u8>>,
    restarting: bool,
}
static STATE: Mutex<State> = Mutex::new(State {
    offer: None,
    ready: None,
    restarting: false,
});

fn current() -> Result<std::path::PathBuf> {
    std::env::current_exe().map_err(|_| "write")
}

// Release the previous instance's WebView profile, shortcuts and companion port first.
pub fn wait_for_previous() {
    let mut args = std::env::args_os().skip(1);
    if !args.next().is_some_and(|a| a == "--after-update") {
        return;
    }
    let Some(pid) = args.next().and_then(|a| a.to_str()?.parse::<u32>().ok()) else {
        return;
    };
    if pid == std::process::id() {
        return;
    }
    unsafe {
        let h = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
        if !h.is_null() {
            let status = WaitForSingleObject(h, 30000);
            CloseHandle(h);
            if status == WAIT_TIMEOUT {
                std::process::exit(1);
            }
        }
    }
}

fn run(action: &str, expected: &str) -> Result<Value> {
    if action == "releases" {
        open::that(RELEASES).map_err(|_| "network")?;
        return Ok(json!({}));
    }
    let mut state = STATE.try_lock().map_err(|_| "busy")?;
    if state.restarting {
        return Err("busy");
    }
    if action == "check" {
        let doc = get(
            "api.github.com",
            "/repos/Stricks13/DeckMonitor/releases/latest",
            512 * 1024,
        )?;
        let release = update_core::check(&doc, VERSION)?;
        state.ready = None;
        state.offer = release;
        return Ok(match &state.offer {
            Some(r) => json!({"state":"available","version":r.version,"size":r.size}),
            None => json!({"state":"current"}),
        });
    }
    let r = state
        .offer
        .as_ref()
        .filter(|r| r.version == expected)
        .ok_or("stale")?
        .clone();
    match action {
        "download" => {
            let file = get("raw.githubusercontent.com", &r.path, r.size)?;
            state.ready = Some(r.executable(&file)?);
            Ok(json!({"state":"ready","version":r.version,"size":r.size}))
        }
        "install" => {
            let bytes = state.ready.as_deref().ok_or("stale")?;
            let path = current()?;
            let dll = path.with_file_name("WebView2Loader.dll");
            if !r.loader_matches(&fs::read(dll).map_err(|_| "loader")?) {
                return Err("loader");
            }
            if !crate::companion::timer::prepare_exit() {return Err("timer");}
            if let Err(e) = update_core::replace_executable(&path, bytes, VERSION, |exe| {
                Command::new(exe)
                    .arg("--after-update")
                    .arg(std::process::id().to_string())
                    .spawn()
                    .is_ok()
            }) {
                crate::companion::timer::abort_exit();
                return Err(e);
            }
            state.restarting = true;
            Ok(json!({"state":"restarting"}))
        }
        _ => Err("format"),
    }
}

#[tauri::command]
pub async fn update_request(
    app: tauri::AppHandle,
    action: String,
    version: String,
) -> Result<Value> {
    let result = tauri::async_runtime::spawn_blocking(move || run(&action, &version))
        .await
        .map_err(|_| "busy")??;
    if result["state"] == "restarting" {
        app.exit(0);
    }
    Ok(result)
}
