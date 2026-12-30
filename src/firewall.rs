// Inspection is read-only. Only a confirmed change invokes the system netsh
// executable with runas. Never elevate the portable DeckMonitor executable.
use crate::{companion, firewall_rule as rule};
use serde_json::{json, Value};
use windows::{
    core::{w, BSTR, HSTRING, PCWSTR},
    Win32::{
        Foundation::{CloseHandle, WAIT_OBJECT_0},
        NetworkManagement::WindowsFirewall::*,
        System::{
            Com::{
                CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
                COINIT_APARTMENTTHREADED,
            },
            SystemInformation::GetSystemDirectoryW,
            Threading::{GetExitCodeProcess, WaitForSingleObject},
        },
        UI::{
            Shell::{
                ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
            },
            WindowsAndMessaging::SW_HIDE,
        },
    },
};

type ResultCode<T> = Result<T, &'static str>;

fn inspect(policy: &INetFwPolicy2, profile: i32, exe: &str, port: u16) -> ResultCode<Value> {
    let group = NET_FW_PROFILE_TYPE2(profile);
    let rules = unsafe { policy.Rules() }.map_err(|_| "inspect")?;
    let mut host = None;
    let state = match unsafe { rules.Item(&BSTR::from(rule::name(profile)?)) } {
        Err(e) if e.code().0 as u32 == 0x80070002 => "missing",
        Err(_) => return Err("inspect"),
        Ok(item) => unsafe {
            if item
                .Description()
                .ok()
                .is_none_or(|d| d.to_string() != rule::OWNER)
                || item.Direction().ok() != Some(NET_FW_RULE_DIR_IN)
            {
                "conflict"
            } else {
                let remote = item.RemoteAddresses().map_err(|_| "inspect")?.to_string();
                let narrow = if profile == rule::PRIVATE {
                    remote.eq_ignore_ascii_case("LocalSubnet")
                } else {
                    host = rule::single_host(&remote).map(|ip| ip.to_string());
                    host.is_some()
                };
                if narrow
                    && item.Action().ok() == Some(NET_FW_ACTION_ALLOW)
                    && item.Profiles().ok() == Some(profile)
                    && item.Protocol().ok() == Some(6)
                    && item.Enabled().is_ok_and(|v| v.as_bool())
                    && item
                        .LocalPorts()
                        .is_ok_and(|v| v.to_string() == port.to_string())
                    && item
                        .ApplicationName()
                        .is_ok_and(|v| v.to_string().eq_ignore_ascii_case(exe))
                {
                    "matched"
                } else {
                    "stale"
                }
            }
        },
    };
    let active = unsafe { policy.CurrentProfileTypes() }.map_err(|_| "inspect")? & profile != 0;
    let enabled = unsafe { policy.get_FirewallEnabled(group) }
        .map_err(|_| "inspect")?
        .as_bool();
    let blocked = unsafe { policy.get_BlockAllInboundTraffic(group) }
        .map_err(|_| "inspect")?
        .as_bool();
    Ok(json!({"active":active,"enabled":enabled,"blocked":blocked,"rule":state,"remote":host}))
}
fn elevate(args: &str) -> ResultCode<()> {
    let mut buf = [0u16; 512];
    let size = unsafe { GetSystemDirectoryW(Some(&mut buf)) } as usize;
    if size == 0 || size >= buf.len() {
        return Err("system");
    }
    let path = String::from_utf16(&buf[..size]).map_err(|_| "system")?;
    let system = HSTRING::from(path.as_str());
    let tool = HSTRING::from(format!(r"{path}\netsh.exe"));
    let parameters = HSTRING::from(args);
    let mut request = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
        lpVerb: w!("runas"),
        lpFile: PCWSTR(tool.as_ptr()),
        lpDirectory: PCWSTR(system.as_ptr()),
        lpParameters: PCWSTR(parameters.as_ptr()),
        nShow: SW_HIDE.0,
        ..Default::default()
    };
    unsafe {
        ShellExecuteExW(&mut request).map_err(|e| {
            if e.code().0 as u32 == 0x800704c7 {
                "cancelled"
            } else {
                "elevation"
            }
        })?;
        let handle = request.hProcess;
        if handle.is_invalid() {
            return Err("elevation");
        }
        let mut code = 1;
        let done = WaitForSingleObject(handle, 30000) == WAIT_OBJECT_0;
        let ok = done && GetExitCodeProcess(handle, &mut code).is_ok() && code == 0;
        let _ = CloseHandle(handle);
        if !done {
            return Err("timeout");
        }
        if !ok {
            return Err("change");
        }
    }
    Ok(())
}
fn run(action: &str, profile: i32, address: &str, expected: u16) -> ResultCode<Value> {
    let status = companion::status();
    let port = status["port"].as_u64().ok_or("port")? as u16;
    let path = std::env::current_exe().map_err(|_| "path")?;
    let exe = path.to_str().ok_or("path")?;
    let policy: INetFwPolicy2 =
        unsafe { CoCreateInstance(&NetFwPolicy2, None, CLSCTX_INPROC_SERVER) }
            .map_err(|_| "inspect")?;
    if action != "check" {
        let info = inspect(&policy, profile, exe, port)?;
        if action == "allow" {
            if expected != port || status["running"] != true || status["legacy"] != false {
                return Err("server");
            }
            if info["active"] != true || info["enabled"] != true || info["blocked"] == true {
                return Err("profile");
            }
        }
        let args = rule::arguments(
            action,
            profile,
            address,
            exe,
            port,
            info["rule"].as_str().ok_or("inspect")?,
        )?;
        elevate(&args)?;
    }
    let private = inspect(&policy, rule::PRIVATE, exe, port)?;
    let public = inspect(&policy, rule::PUBLIC, exe, port)?;
    if action != "check" {
        let after = if profile == rule::PRIVATE {
            &private
        } else {
            &public
        };
        if action == "allow" && profile == rule::PUBLIC && after["remote"] != address {
            return Err("verify");
        }
        if after["rule"]
            != if action == "allow" {
                "matched"
            } else {
                "missing"
            }
        {
            return Err("verify");
        }
    }
    Ok(json!({"private":private,"public":public,"port":port}))
}

#[tauri::command]
pub async fn companion_firewall(
    action: String,
    profile: i32,
    address: String,
    port: u16,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // A fresh COM apartment also isolates this from the WebView UI thread.
        std::thread::spawn(move || {
            unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }
                .ok()
                .map_err(|_| "inspect")?;
            let result = run(&action, profile, &address, port);
            unsafe { CoUninitialize() };
            result
        })
        .join()
        .unwrap_or(Err("inspect"))
    })
    .await
    .map_err(|_| "inspect".to_string())?
    .map_err(String::from)
}
