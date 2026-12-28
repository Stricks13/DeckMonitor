// Release preflight for a checkout of the immutable downloads commit.
// No network requests, process launches or filesystem writes.
#[allow(dead_code)]
#[path = "../../../src/update_core.rs"]
mod update_core;

fn main() {
    use std::fs;
    let mut args = std::env::args_os().skip(1);
    let metadata = fs::read(args.next().expect("GitHub release JSON")).unwrap();
    let folder = std::path::PathBuf::from(args.next().expect("Downloads folder"));
    let release = update_core::check(&metadata, "0.0.0").unwrap().unwrap();
    assert!(update_core::check(&metadata, &release.version)
        .unwrap()
        .is_none());
    let zip = fs::read(folder.join(release.path.rsplit('/').next().unwrap())).unwrap();
    let exe = release.executable(&zip).expect("ZIP or EXE integrity error");
    let build = std::path::PathBuf::from(args.next().expect("Windows release build folder"));
    assert!(release.loader_matches(&fs::read(build.join("WebView2Loader.dll")).unwrap()));
    assert!(fs::read(build.join("deckmonitor.exe")).unwrap() == exe);
    println!("Verified release signature, ZIP and Windows binaries");
}
