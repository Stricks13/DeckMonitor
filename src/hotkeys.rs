// Global compact-deck hotkeys via Win32 RegisterHotKey, with a
// WH_KEYBOARD_LL low-level hook as fallback.
//
// Registrations live on a dedicated thread with its own message loop:
// RegisterHotKey(NULL, ...) posts WM_HOTKEY to that thread's queue, and
// the thread forwards presses to the UI as `compact-hotkey` events.
// `hotkeys_set` replaces the whole set (folder/layout/scope changes)
// and returns one detailed result per requested registration:
// `{index, vk, ok, error}` where `error` is null on success and an OS
// error string (numeric code first) on failure, e.g. because another
// program already owns the combination. A pseudo-entry with
// `index: -1, vk: 0` reports failure to install the fallback hook.
//
// Why the hook as well: on the user's machine every global (and, oddly,
// in-app) shortcut stayed dead even after the RegisterHotKey id range
// was fixed, with no visible error. The hook observes key-downs
// system-wide and emits the same `compact-hotkey` event when the vk +
// modifier state matches a registered combination, so the shortcut
// still works if RegisterHotKey registrations silently never fire.
// It never swallows keys (always CallNextHookEx), never stores or logs
// keystrokes — it only compares against the registered list — and the
// UI de-duplicates the double delivery (RegisterHotKey + hook + in-app
// keydown) within 350 ms. The hook is installed only while the
// registration list is non-empty (global scope, any layout).
use serde_json::{json, Value};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

#[derive(Clone)]
pub struct Hotkey {
    index: u32,
    mods: u32,
    vk: u32,
}

type Reply = Sender<Vec<Value>>;

struct Worker {
    thread_id: u32,
    tx: Sender<(Vec<Hotkey>, Reply)>,
}

#[derive(Default)]
pub struct Hotkeys(Mutex<Option<Worker>>);

#[tauri::command]
pub fn hotkeys_set(
    app: AppHandle,
    state: State<'_, Hotkeys>,
    hotkeys: Vec<Value>,
) -> Result<Vec<Value>, String> {
    let list: Vec<Hotkey> = hotkeys
        .iter()
        .filter_map(|v| {
            Some(Hotkey {
                index: v.get("index")?.as_u64()? as u32,
                mods: v.get("mods")?.as_u64()? as u32,
                vk: v.get("vk")?.as_u64()? as u32,
            })
        })
        .collect();
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    if slot.is_none() {
        *slot = Some(spawn(app)?);
    }
    let worker = slot.as_ref().unwrap();
    let (reply_tx, reply_rx) = channel();
    worker
        .tx
        .send((list, reply_tx))
        .map_err(|e| e.to_string())?;
    // PostThreadMessage fails until the worker has created its message
    // queue. Retry briefly instead of losing the first registration.
    for _ in 0..50 {
        if wake(worker.thread_id) {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    reply_rx
        .recv_timeout(std::time::Duration::from_secs(3))
        .map_err(|e| e.to_string())
}

#[cfg(windows)]
fn wake(thread_id: u32) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{PostThreadMessageW, WM_APP};
    unsafe {
        PostThreadMessageW(
            thread_id,
            WM_APP + 1,
            Default::default(),
            Default::default(),
        )
        .is_ok()
    }
}

#[cfg(not(windows))]
fn wake(_thread_id: u32) -> bool {
    true
}

/// Format a windows HRESULT as the plain Win32 error code first
/// (1409 = ERROR_HOTKEY_ALREADY_REGISTERED) so the settings diagnostic
/// line is readable in a screenshot.
#[cfg(windows)]
fn os_error(hresult: i32, message: String) -> String {
    let hr = hresult as u32;
    if hr >> 16 == 0x8007 {
        let code = hr & 0xffff;
        format!("{code} (0x{code:x}) {message}")
    } else {
        format!("HRESULT 0x{hr:08x} {message}")
    }
}

// ── low-level keyboard hook fallback ────────────────────────────────────
// The hook callback can only reach global state. It holds just the
// registered combinations, the AppHandle to emit to, and the set of
// vks currently held down (to suppress auto-repeat, mirroring
// MOD_NOREPEAT). Nothing about unmatched keys is kept.
#[cfg(windows)]
struct HookState {
    // The callback only sends the matched index through this channel;
    // a worker thread does the actual emit. Calling app.emit inside
    // the low-level hook callback can exceed LowLevelHooksTimeout and
    // Windows then silently removes the hook.
    tx: Sender<u32>,
    list: Vec<Hotkey>,
    down: Vec<u32>,
}

#[cfg(windows)]
static HOOK_STATE: Mutex<Option<HookState>> = Mutex::new(None);

/// Modifier bitmask in RegisterHotKey terms (alt=1, ctrl=2, shift=4,
/// win=8) from the current physical modifier state.
#[cfg(windows)]
fn current_mods() -> u32 {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    let down = |vk: i32| unsafe { GetAsyncKeyState(vk) } as u16 & 0x8000 != 0;
    (if down(VK_MENU.0 as i32) { 1 } else { 0 })
        | (if down(VK_CONTROL.0 as i32) { 2 } else { 0 })
        | (if down(VK_SHIFT.0 as i32) { 4 } else { 0 })
        | (if down(VK_LWIN.0 as i32) || down(VK_RWIN.0 as i32) {
            8
        } else {
            0
        })
}

/// Find the button for a pressed vk + modifier mask. Exact vk matches
/// win first so a custom Digit-row shortcut beats the numpad alias;
/// then a Digit-row vk (0x30..=0x39) also matches the corresponding
/// numpad registration (0x60..=0x69), for keyboards without a numpad
/// or with NumLock quirks. NumLock-off navigation aliases are already
/// separate entries in the list, so they match exactly.
#[cfg(windows)]
fn match_hotkey(list: &[Hotkey], vk: u32, mods: u32) -> Option<u32> {
    let hit = |want_vk: u32| {
        list.iter()
            .find(|hk| hk.vk == want_vk && hk.mods & 0xf == mods)
            .map(|hk| hk.index)
    };
    hit(vk).or_else(|| {
        if (0x30..=0x39).contains(&vk) {
            hit(vk - 0x30 + 0x60)
        } else {
            None
        }
    })
}

#[cfg(windows)]
unsafe extern "system" fn keyboard_hook(
    code: i32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, KBDLLHOOKSTRUCT, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
    };
    if code >= 0 && lparam.0 != 0 {
        let msg = wparam.0 as u32;
        let info = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
        let vk = info.vkCode;
        if msg == WM_KEYUP || msg == WM_SYSKEYUP {
            if let Ok(mut slot) = HOOK_STATE.lock() {
                if let Some(state) = slot.as_mut() {
                    state.down.retain(|&held| held != vk);
                }
            }
        } else if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
            // Match under the lock, emit after dropping it: the callback
            // must stay fast or Windows silently removes the hook
            // (LowLevelHooksTimeout).
            let matched = HOOK_STATE.lock().ok().and_then(|mut slot| {
                let state = slot.as_mut()?;
                if state.down.contains(&vk) {
                    return None; // auto-repeat while held
                }
                state.down.push(vk);
                let index = match_hotkey(&state.list, vk, current_mods())?;
                Some((state.tx.clone(), index))
            });
            if let Some((tx, index)) = matched {
                let _ = tx.send(index);
            }
        }
    }
    // Never swallow the key: other apps (and RegisterHotKey delivery)
    // must see it exactly as if the hook were not installed.
    CallNextHookEx(None, code, wparam, lparam)
}

#[cfg(windows)]
fn spawn(app: AppHandle) -> Result<Worker, String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetMessageW, PeekMessageW, SetWindowsHookExW, UnhookWindowsHookEx, HHOOK, MSG, PM_NOREMOVE,
        WH_KEYBOARD_LL, WM_APP, WM_HOTKEY, WM_USER,
    };

    let (tx, rx) = channel::<(Vec<Hotkey>, Reply)>();
    let (id_tx, id_rx) = channel::<u32>();
    // Emitter thread: hook callbacks and WM_HOTKEY only enqueue indices.
    let (emit_tx, emit_rx) = channel::<u32>();
    {
        let app = app.clone();
        std::thread::spawn(move || {
            while let Ok(index) = emit_rx.recv() {
                let _ = app.emit("compact-hotkey", index);
            }
        });
    }
    std::thread::spawn(move || {
        let mut msg = MSG::default();
        unsafe {
            // Force creation of this thread's message queue before the
            // main thread can PostThreadMessage to it. Without this the
            // first wake-up could be lost and no hotkey ever registered.
            let _ = PeekMessageW(&mut msg, None, WM_USER, WM_USER, PM_NOREMOVE);
            let _ = id_tx.send(GetCurrentThreadId());
        }
        // (registration id, button index); ids are sequential because one
        // button can have two registrations (numpad + NumLock-off alias).
        let mut registered: Vec<(i32, u32)> = Vec::new();
        let mut hook: Option<HHOOK> = None;
        loop {
            let got = unsafe { GetMessageW(&mut msg, None, 0, 0) };
            if got.0 <= 0 {
                break;
            }
            match msg.message {
                WM_HOTKEY => {
                    let id = msg.wParam.0 as i32;
                    if let Some((_, index)) = registered.iter().find(|(rid, _)| *rid == id) {
                        let _ = emit_tx.send(*index);
                    }
                }
                m if m == WM_APP + 1 => {
                    while let Ok((list, reply)) = rx.try_recv() {
                        for (id, _) in registered.drain(..) {
                            unsafe {
                                let _ = UnregisterHotKey(None::<HWND>, id);
                            }
                        }
                        let mut results: Vec<Value> = Vec::with_capacity(list.len() + 1);
                        for (slot, hk) in list.iter().enumerate() {
                            // RegisterHotKey ids for an application must be
                            // in 0x0000..=0xBFFF; 0xC000..=0xFFFF is the
                            // GlobalAddAtom range reserved for shared DLLs.
                            // The previous base 0xd000 made every single
                            // registration fail on Windows.
                            let id = 0x1000 + slot as i32;
                            debug_assert!(id <= 0xbfff);
                            let ok = unsafe {
                                RegisterHotKey(None::<HWND>, id, HOT_KEY_MODIFIERS(hk.mods), hk.vk)
                            };
                            match ok {
                                Ok(()) => {
                                    registered.push((id, hk.index));
                                    results.push(json!({
                                        "index": hk.index, "vk": hk.vk,
                                        "ok": true, "error": null,
                                    }));
                                }
                                Err(e) => {
                                    let error = os_error(e.code().0, e.message());
                                    eprintln!(
                                        "hotkeys: RegisterHotKey id={id:#x} mods={:#x} vk={:#x} failed: {error}",
                                        hk.mods, hk.vk
                                    );
                                    results.push(json!({
                                        "index": hk.index, "vk": hk.vk,
                                        "ok": false, "error": error,
                                    }));
                                }
                            }
                        }
                        // Fallback hook: installed on this thread (it has
                        // the message loop the hook callback needs) only
                        // while a non-empty list is active.
                        if list.is_empty() {
                            if let Some(h) = hook.take() {
                                unsafe {
                                    let _ = UnhookWindowsHookEx(h);
                                }
                            }
                            if let Ok(mut slot) = HOOK_STATE.lock() {
                                *slot = None;
                            }
                        } else {
                            if let Ok(mut slot) = HOOK_STATE.lock() {
                                *slot = Some(HookState {
                                    tx: emit_tx.clone(),
                                    list: list.clone(),
                                    down: Vec::new(),
                                });
                            }
                            if hook.is_none() {
                                // Pass our own module handle explicitly:
                                // a NULL hmod is accepted on some Windows
                                // builds and rejected on others, which
                                // would silently kill the fallback.
                                let hmod = unsafe {
                                    windows::Win32::System::LibraryLoader::GetModuleHandleW(None)
                                }
                                .ok()
                                .map(|h| windows::Win32::Foundation::HINSTANCE(h.0));
                                match unsafe {
                                    SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook), hmod, 0)
                                } {
                                    Ok(h) => hook = Some(h),
                                    Err(e) => {
                                        let error = os_error(e.code().0, e.message());
                                        eprintln!(
                                            "hotkeys: SetWindowsHookExW(WH_KEYBOARD_LL) failed: {error}"
                                        );
                                        // Pseudo-entry: the UI shows this
                                        // separately from per-button results.
                                        results.push(json!({
                                            "index": -1, "vk": 0,
                                            "ok": false, "error": error,
                                        }));
                                    }
                                }
                            }
                        }
                        let _ = reply.send(results);
                    }
                }
                _ => unsafe {
                    use windows::Win32::UI::WindowsAndMessaging::{
                        DispatchMessageW, TranslateMessage,
                    };
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                },
            }
        }
        if let Some(h) = hook.take() {
            unsafe {
                let _ = UnhookWindowsHookEx(h);
            }
        }
    });
    let thread_id = id_rx
        .recv_timeout(std::time::Duration::from_secs(3))
        .map_err(|e| e.to_string())?;
    Ok(Worker { thread_id, tx })
}

#[cfg(not(windows))]
fn spawn(_app: AppHandle) -> Result<Worker, String> {
    // Non-Windows builds report every hotkey as unregistrable; the UI
    // falls back to in-app shortcuts.
    let (tx, rx) = channel::<(Vec<Hotkey>, Reply)>();
    std::thread::spawn(move || {
        while let Ok((list, reply)) = rx.recv() {
            let _ = reply.send(
                list.iter()
                    .map(|hk| {
                        json!({
                            "index": hk.index, "vk": hk.vk, "ok": false,
                            "error": "unsupported platform (not Windows)",
                        })
                    })
                    .collect(),
            );
        }
    });
    Ok(Worker { thread_id: 0, tx })
}
