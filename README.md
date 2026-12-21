# DeckMonitor

[**Download for Windows x64**](https://github.com/Stricks13/DeckMonitor/releases/latest) · [한국어 안내](README.ko.md) · [Buy Me a Coffee](https://buymeacoffee.com/stricks13)

Turn a spare touchscreen into a Windows dashboard. Keep hardware stats in view, open apps and files, and control music without covering your main display.

![DeckMonitor showing a clock, system sensors and touch shortcuts](docs/english.jpg)

## Get started

1. Open **Download for Windows x64** and choose **DeckMonitor-0.16.2-win64.zip** under Assets. Extract the entire archive.
2. Run **DeckMonitor-0.16.2.exe**. You need the Microsoft Edge WebView2 Runtime.
3. Press and hold a tile to edit it. Use the gear to change the layout, dock, wallpaper and sensors.

The dashboard starts in Korean when your Windows display language is Korean and in English otherwise. Choosing **English** or **한국어** in Settings reloads the app and saves your preference locally. Media titles and custom file names keep their original text.

## Make it yours

- Group shortcuts into folders on the bottom dock.
- Choose live graphs or gauges and set temperature colors. Sensor availability depends on your hardware and drivers.
- Control playback, adjust per-app volume and switch audio outputs.
- Use a local image or video as your wallpaper.

This is a preview build. Touch behavior and focus during games still need testing on more devices.

## Build and test on Windows

Install stable Rust, Visual Studio C++ Build Tools, the Windows SDK and WebView2. Browser tests use Node.js 22 and Microsoft Edge.

~~~sh
cargo build --locked --release
cargo test --locked
npm ci --ignore-scripts
npm test
npm run test:home
~~~

The executable is in **target/release/deckmonitor.exe**.

## Redistribution and sales

You need prior permission from the copyright holder to redistribute modified versions of DeckMonitor or to sell the original or any modified version.

Third-party components are subject to their [respective licenses](NOTICE.md).

## Support

If DeckMonitor makes your setup more useful, you can [buy me a coffee](https://buymeacoffee.com/stricks13) to help fund development and hardware testing.
