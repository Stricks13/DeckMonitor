//! A single in-memory reservation per PC. Only the worker commits a power
//! operation. Requests, revocations and that commit all use the server lock.
use super::{allowed, state, Inner};
use serde_json::{json, Value};
use std::sync::Condvar;
use std::time::Duration;

const MINUTE: u64 = 60_000;
const LIMIT: u64 = 24 * 60 * MINUTE;
static CHANGED: Condvar = Condvar::new();

// Both clocks are monotonic. Windows' unbiased clock excludes suspended
// time, so a resume across the deadline cannot cause a delayed shutdown.
#[derive(Clone, Copy, Default)]
struct Time {
    elapsed: u64,
    awake: u64,
}

#[cfg(windows)]
fn now() -> Time {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetTickCount64() -> u64;
        fn QueryUnbiasedInterruptTime(t: *mut u64) -> i32;
    }
    let mut awake = 0;
    // SAFETY: the output pointer is valid for one u64. On failure keep
    // awake at zero, which makes the timer fail closed.
    unsafe {
        if QueryUnbiasedInterruptTime(&mut awake) == 0 {
            awake = 0;
        }
        Time {
            elapsed: GetTickCount64(),
            awake: awake / 10_000,
        }
    }
}

#[cfg(not(windows))]
fn now() -> Time {
    use std::time::Instant;
    static ORIGIN: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
    let ms = ORIGIN.get_or_init(Instant::now).elapsed().as_millis() as u64 + 1;
    Time {
        elapsed: ms,
        awake: ms,
    }
}

struct Reservation {
    owner: String,
    action: &'static str,
    start: u64,
    deadline: u64,
    last: Time,
}

#[derive(Default)]
pub(super) struct Timer {
    revision: u64,
    reservation: Option<Reservation>,
    executing: bool,
    outcome: Option<&'static str>,
    worker: bool,
    exiting: bool,
    manual: bool,
}

impl Timer {
    fn busy(&self) -> bool {
        self.reservation.is_some() || self.executing
    }
    fn changed(&mut self, outcome: Option<&'static str>) {
        self.revision += 1;
        self.outcome = outcome;
        CHANGED.notify_one();
    }
    pub(super) fn invalidate(&mut self, owner: Option<&str>) {
        if self
            .reservation
            .as_ref()
            .is_some_and(|r| owner.is_none_or(|id| r.owner == id))
        {
            self.reservation = None;
            self.changed(Some("revoked"));
        }
    }
    pub(super) fn snapshot(&self, viewer: Option<&str>) -> Value {
        let mut v =
            json!({"revision":self.revision, "executing":self.executing, "outcome":self.outcome});
        if let Some(r) = &self.reservation {
            v["action"] = json!(r.action);
            v["remainingMs"] = json!(r.deadline.saturating_sub(now().elapsed));
            v["totalMs"] = json!(r.deadline - r.start);
            v["mine"] = json!(viewer.is_none_or(|id| id == r.owner));
        }
        v
    }
    fn cancel(&mut self, revision: u64) -> Result<(), &'static str> {
        if revision != self.revision || self.reservation.is_none() {
            return Err("stale");
        }
        self.reservation = None;
        self.changed(Some("cancelled"));
        Ok(())
    }
    fn edit(&mut self, owner: &str, p: &Value, time: Time) -> Result<(), &'static str> {
        if p["revision"].as_u64() != Some(self.revision) {
            return Err("stale");
        }
        if self.exiting || self.executing || self.manual {
            return Err("busy");
        }
        if self.reservation.as_ref().is_some_and(|r| r.owner != owner) {
            return Err("owner");
        }
        match p["op"].as_str() {
            Some("cancel") => return self.cancel(self.revision),
            Some("start") => {
                if self.busy() {
                    return Err("busy");
                }
                let minutes = p["minutes"]
                    .as_u64()
                    .filter(|n| (1..=1440).contains(n))
                    .ok_or("range")?;
                let action = match p["action"].as_str() {
                    Some("shutdown") => "shutdown",
                    Some("sleep") => "sleep",
                    _ => return Err("action"),
                };
                if time.awake == 0 {
                    return Err("clock");
                }
                self.reservation = Some(Reservation {
                    owner: owner.to_owned(),
                    action,
                    start: time.elapsed,
                    deadline: time.elapsed + minutes * MINUTE,
                    last: time,
                });
            }
            Some("extend") => {
                let minutes = p["minutes"]
                    .as_u64()
                    .filter(|n| matches!(n, 10 | 30))
                    .ok_or("range")?;
                let r = self.reservation.as_mut().ok_or("stale")?;
                if r.deadline <= time.elapsed {
                    return Err("stale");
                }
                if r.deadline - r.start + minutes * MINUTE > LIMIT {
                    return Err("range");
                }
                r.deadline += minutes * MINUTE;
            }
            _ => return Err("action"),
        }
        self.changed(None);
        Ok(())
    }

    // Take the reservation exactly once, before releasing the lock to call
    // the OS. A late cancel cannot acknowledge success after this point.
    fn advance(&mut self, time: Time) -> Option<&'static str> {
        let r = self.reservation.as_mut()?;
        let interval = time.elapsed.saturating_sub(r.last.elapsed);
        let awake = time.awake.saturating_sub(r.last.awake);
        r.last = time;
        if time.awake == 0
            || (time.elapsed + 5000 >= r.deadline && (interval > 5000 || interval > awake + 100))
        {
            self.reservation = None;
            self.changed(Some("missed"));
            return None;
        }
        if time.elapsed < r.deadline {
            return None;
        }
        let action = r.action;
        self.reservation = None;
        self.executing = true;
        self.changed(None);
        Some(action)
    }
    fn finish(&mut self, ok: bool) {
        self.executing = false;
        self.changed(Some(if ok { "sent" } else { "failed" }));
    }
}

fn authorized(i: &Inner, device: &str, session: uuid::Uuid) -> bool {
    i.running
        && i.pin.is_some()
        && allowed(i, device, "power")
        && i.clients.get(device).is_some_and(|c| c.0 == session)
}

pub(super) fn request(device: &str, session: uuid::Uuid, p: &Value) -> Result<Value, &'static str> {
    let mut i = state().lock().unwrap();
    if !authorized(&i, device, session) {
        return Err("permission");
    }
    if !i.timer.worker {
        std::thread::Builder::new()
            .name("sleep-timer".into())
            .spawn(worker)
            .map_err(|_| "busy")?;
        i.timer.worker = true;
    }
    i.timer.edit(device, p, now())?;
    Ok(i.timer.snapshot(Some(device)))
}

// Direct power actions and timer firing must not compete. Locking the
// workstation is independent of a pending sleep/shutdown.
pub(super) fn power(device: &str, session: uuid::Uuid, action: &str) -> Result<(), String> {
    let run = {
        let mut i = state().lock().unwrap();
        if !authorized(&i, device, session) {
            return Err("PC에서 전원 권한을 허용해 주세요".into());
        }
        if action != "lock" {
            if i.timer.busy() || i.timer.manual || i.timer.exiting {
                return Err(
                    "취침 타이머를 먼저 취소하거나 진행 중인 작업이 끝날 때까지 기다리세요.".into(),
                );
            }
            i.timer.manual = true;
        }
        i.hooks.power
    };
    let result = run(action);
    if action != "lock" {
        state().lock().unwrap().timer.manual = false;
    }
    result
}

fn worker() {
    let mut last = (0, 0);
    loop {
        let mut i = state().lock().unwrap();
        while !i.timer.busy() && i.timer.revision == last.0 {
            i = CHANGED.wait(i).unwrap();
        }
        if let Some(r) = &i.timer.reservation {
            if !i.running || i.pin.is_none() || !allowed(&i, &r.owner, "power") {
                i.timer.invalidate(None);
            }
        }
        if let Some(action) = i.timer.advance(now()) {
            let run = i.hooks.power;
            drop(i);
            let ok = run(action).is_ok();
            state().lock().unwrap().timer.finish(ok);
            continue;
        }
        let snapshot = i.timer.snapshot(None);
        let current = (
            i.timer.revision,
            snapshot["remainingMs"].as_u64().unwrap_or(0).div_ceil(1000),
        );
        if current != last {
            last = current;
            let notify = i.hooks.timer_changed;
            drop(i);
            notify(snapshot);
        } else {
            drop(CHANGED.wait_timeout(i, Duration::from_millis(250)).unwrap());
        }
    }
}

pub fn status() -> Value {
    state().lock().unwrap().timer.snapshot(None)
}
pub fn cancel(revision: u64) -> bool {
    state().lock().unwrap().timer.cancel(revision).is_ok()
}

// Reserve the right to exit before replacing the executable or closing
// the last window. Do not silently discard a pending timer.
pub fn prepare_exit() -> bool {
    let mut i = state().lock().unwrap();
    if i.timer.busy() || i.timer.exiting {
        return false;
    }
    i.timer.exiting = true;
    true
}
pub fn abort_exit() {
    state().lock().unwrap().timer.exiting = false;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(ms: u64) -> Time {
        Time {
            elapsed: ms + 1,
            awake: ms + 1,
        }
    }
    fn start(revision: u64, action: &str, minutes: u64) -> Value {
        json!({"op":"start","revision":revision,"minutes":minutes,"action":action})
    }
    fn armed() -> Timer {
        let mut t = Timer::default();
        t.edit("A", &start(0, "shutdown", 1), at(0)).unwrap();
        t
    }
    #[test]
    fn bounds_and_allowlist() {
        let mut t = Timer::default();
        for bad in [
            start(0, "shutdown", 0),
            start(0, "sleep", 1441),
            start(0, "restart", 1),
            start(0, "/s /f", 5),
            json!({"op":"start","revision":0,"action":"shutdown","minutes":1.5}),
            json!({"op":"start","revision":0,"action":"shutdown","minutes":"60"}),
        ] {
            assert!(t.edit("A", &bad, at(0)).is_err());
        }
        t.edit("A", &start(0, "sleep", 1440), at(0)).unwrap();
        assert!(t
            .edit(
                "A",
                &json!({"revision":1,"op":"extend","minutes":10}),
                at(10)
            )
            .is_err());
        assert_eq!(t.snapshot(Some("A"))["totalMs"], LIMIT);
    }
    #[test]
    fn stale_or_duplicate_commands_never_replace_a_timer() {
        let mut t = armed();
        assert_eq!(t.edit("A", &start(0, "shutdown", 1), at(0)), Err("stale"));
        assert_eq!(t.edit("A", &start(1, "sleep", 10), at(0)), Err("busy"));
        let extra = json!({"op":"extend","revision":1,"minutes":30});
        assert_eq!(t.edit("B", &extra, at(5)), Err("owner"));
        assert_eq!(t.snapshot(Some("B"))["mine"], false);
        t.edit("A", &extra, at(5)).unwrap();
        assert_eq!(t.edit("A", &extra, at(6)), Err("stale"));
        assert_eq!(t.reservation.as_ref().unwrap().deadline, 31 * MINUTE + 1);
        assert_eq!(t.cancel(1), Err("stale"));
        t.cancel(2).unwrap();
        t.edit("A", &start(3, "sleep", 2), at(100)).unwrap();
        assert!(t.cancel(2).is_err());
        assert!(t.busy());
    }
    #[test]
    fn cancel_before_commit_or_commit_exactly_once() {
        for cancel in [false, true] {
            let mut t = armed();
            for ms in (1000..MINUTE).step_by(1000) {
                assert_eq!(t.advance(at(ms)), None);
            }
            assert_eq!(t.advance(at(MINUTE - 1)), None);
            if cancel {
                t.cancel(1).unwrap();
            }
            assert_eq!(t.advance(at(MINUTE)), (!cancel).then_some("shutdown"));
            assert_eq!(t.advance(at(MINUTE + 1)), None);
            assert_eq!(t.cancel(1), Err("stale"));
            if !cancel {
                assert_eq!(
                    t.edit("A", &start(2, "sleep", 1), at(MINUTE + 2)),
                    Err("busy")
                );
                t.finish(false);
                assert_eq!(t.snapshot(None)["outcome"], "failed");
            }
            assert!(!t.busy());
        }
    }
    #[test]
    fn never_fire_after_stall_or_suspended_deadline() {
        for time in [
            at(MINUTE + 6000),
            Time {
                elapsed: MINUTE + 600,
                awake: MINUTE - 970,
            },
        ] {
            let mut t = armed();
            t.advance(at(MINUTE - 6000));
            t.advance(at(MINUTE - 1000));
            assert!(t.busy());
            assert_eq!(t.advance(time), None);
            assert_eq!(t.outcome, Some("missed"));
            assert!(!t.busy());
        }
    }
    #[test]
    fn owner_revocation_and_server_stop() {
        let mut t = armed();
        t.invalidate(Some("B"));
        assert!(t.busy());
        t.invalidate(Some("A"));
        assert_eq!(t.advance(at(MINUTE)), None);
        assert_eq!(t.outcome, Some("revoked"));
        let mut t = armed();
        t.invalidate(None);
        assert!(!t.busy());
        t.exiting = true;
        assert_eq!(t.edit("A", &start(2, "sleep", 1), at(0)), Err("busy"));
    }
}
