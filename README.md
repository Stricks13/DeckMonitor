# DeckMonitor

[한국어](README.ko.md) · [Windows x64 ZIP](https://raw.githubusercontent.com/Stricks13/DeckMonitor/2ae460492fcd27c0e259899de1afe456ffd28d73/DeckMonitor-0.20.0-win64.zip) · [Android APK](https://raw.githubusercontent.com/Stricks13/DeckMonitor/2ae460492fcd27c0e259899de1afe456ffd28d73/DeckMonitor-0.3.1-android.apk) · [Release notes and checksums](https://github.com/Stricks13/DeckMonitor/releases/tag/v0.20.0)

Turn a Windows touchscreen into a control panel, or use a spare Android phone to control your PC over your local network. Launch a shortcut, watch GPU temperature or turn down a single app without leaving your game.

[![Windows spatial dashboard beside the Android shortcut deck, using sample data](docs/deckmonitor-en.jpg)](docs/windows-en.jpg)

## Get started

1. **Windows 0.20.0** — Quit any previous copy from the tray. Extract the whole ZIP and run `DeckMonitor-0.20.0.exe` next to `WebView2Loader.dll`. Microsoft Edge WebView2 Runtime is required. The Windows preview is unsigned.
2. **Android 0.3.1** — Install the APK on Android 7 or newer with an up-to-date Android System WebView. The companion UI is in Korean. Tap **데모 모드로 둘러보기** to explore without a PC.
3. **Pair** — On a trusted local network, open the PC settings, find **모바일 연결 · QR** and start the server to show a QR code. Tap **QR 스캔** on the phone. The one-time code expires after two minutes. Keep the PC app running.

The Windows dashboard also works on its own. Choose English or Korean in Settings. If you use login startup, register the new executable after moving it.

## Set up your deck

| Windows | Android |
| --- | --- |
| Choose from five layouts, including a compact deck and a spatial dashboard. | Save separate portrait and landscape layouts, reorder tiles and choose from three icon styles. |
| Group apps and files in dock folders, assign hotkeys and view live sensor graphs. | Swipe between folders or switch automatically based on the active PC app with permission. |
| Control playback, individual app volumes and audio outputs. | Adjust PC volume and playback, or switch to a clock while charging. |
| Pick a local photo or video and adjust the framing. | Import a PC wallpaper or use a local photo, GIF or video. Follow the PC accent or choose your own. |

[![Android landscape demo with the volume slider on the right](docs/android-landscape.png)](docs/android-portrait.png)

*Screenshots use demo data. Sensor availability depends on hardware and drivers.*

## Connection and privacy

- The QR code pins the PC certificate. Keep legacy plaintext compatibility off. Scan only a code displayed on your own PC.
- Use a trusted private network. The default TCP port is **47821**. Do not forward it to the internet. If the PC address changes, retry discovery or enter the current IP and port under **IP · 포트 직접 지정**.
- After a timeout, **Wi-Fi로 직접 재연결** opts this PC into a direct Wi-Fi connection outside the VPN where device policy allows it. Certificate checks still apply.
- Sharing the foreground app name and allowing lock, sleep, restart or shutdown are separate per-device permissions. Both start off. Only grant power control to trusted devices. Save your work before using it.

## Build and test

For Windows, install stable Rust, Visual Studio C++ Build Tools, the Windows SDK and WebView2. Browser tests use Node.js 22 and Edge.

```sh
cargo build --locked --release
cargo test --locked
npm ci --ignore-scripts
npm test
npm run test:home
```

The Windows executable is in `target/release/`. See the [Android build and test guide](mobile/README.md) for the Gradle project. The APK must be signed with your own key for installation.

## Redistribution and sales

You need prior permission from the copyright holder to redistribute modified versions of DeckMonitor or to sell the original or any modified version. Third-party components are subject to their [respective licenses](NOTICE.md).

[Buy Me a Coffee](https://buymeacoffee.com/stricks13)
