# DeckMonitor

[한국어](README.ko.md) · [Latest downloads · Windows ZIP / Android APK](https://github.com/Stricks13/DeckMonitor/releases/latest) · [Copyright and terms of use](#copyright-and-terms-of-use)

Turn a Windows touchscreen into a control panel, or use a spare Android phone to control your PC over your local network. Launch a shortcut, watch GPU temperature or turn down a single app without leaving your game.

[![Windows Classic layout beside the Android shortcut deck, using sample data](docs/deckmonitor-en.jpg)](docs/windows-en.jpg)

## Get started

Select **Windows x64 · ZIP** or **Android · APK** at the top of the latest release. You can also expand **Assets** and choose the file ending in `-win64.zip` or `-android.apk`. The SHA-256 file lets you verify both downloads. The two **Source code** archives are for developers.

1. **Windows x64** — Quit any previous copy from the tray. Extract the whole ZIP and run the DeckMonitor executable in the same folder as `WebView2Loader.dll`. Microsoft Edge WebView2 Runtime is required. The Windows executable is unsigned.
2. **Android** — Install the APK on Android 7 or newer with an up-to-date Android System WebView. The APK is signed with a test key. The app follows the device language by default. Choose English or Korean on the connection screen or in Settings. Tap **Explore demo mode** to explore without a PC.
3. **Pair** — On a trusted local network, open the PC settings, find **Mobile & QR** and start the server to show a QR code. Tap **Scan QR code** on the phone. The one-time code expires after two minutes. Keep the PC app running.

The Windows dashboard also works on its own. Choose English or Korean in Settings. If you use login startup, register the new executable after moving it.

## Automatic updates

Install the first updater-enabled build manually. Use **Settings → Updates** for daily GitHub checks or **Check now**. Automatic downloads are optional. Save your edits before confirming a Windows restart. Android also offers **App updates** on the pairing screen and requires system installation approval. [Update and recovery guide](docs/updates.md)

## Build your Windows deck

### Find a setting

Search for **blur**, **QR** or **hotkey**. Wide windows keep the category list beside the controls. In compact windows use the back arrow to return to categories. Sensors, the settings button and mobile pairing each have their own page.

![Adjusting default button opacity and blur in Design settings](docs/settings-en.jpg)

### Choose a layout

| Layout | Best for |
| --- | --- |
| Classic | Arrange the clock, sensors, playback bar and buttons by hand. |
| Living Wallpaper | Keep a photo or video in the center and controls along the edges. |
| Modes | Move between home, gaming, media and work screens. |
| Spatial Dashboard | Watch graphs, playback and app volumes side by side. |
| Compact Deck | Keep shortcuts within reach in a small window. |

### Set button styles across layouts

In **Settings → Design → Button style · All layouts**, choose Glass, Minimal Light, OLED Dark or Original. Adjust the default button opacity and blur independently. Individual button designs take priority over per-layout tile settings, which take priority over these defaults. To use the defaults again, reset the individual button design and the tile settings for that layout.

### Organize shortcuts

Classic has eight dock slots and twelve buttons per folder. Put your editor and project files in Work, then switch to Media for playback controls. The clock and sensor cards stay in place.

1. **Hold a dock button for two seconds or right-click it** to assign a folder. Use the dock editor in the button and hotkey settings to fill empty slots.
2. Open the folder and hold a tile. Pick an executable, a Windows shortcut or a document. A document opens with its associated app.
3. In the [button designer](docs/button-editor.jpg), adjust the icon, label size, finish, opacity and corners. Apply the preview and save the button.

### Customize widgets and wallpaper

Open **Settings → Design → Edit layout**. Drag widgets to move them or resize them using their handles. Scale the dashboard from 70% to 100% in 5% increments without changing Windows display scaling.

In the [layout editor](docs/placement-en.jpg), a red outline marks an occupied spot. Releasing there returns the widget to its starting point. Press **Esc** to cancel a drag or **Ctrl+Z** to undo the last change while editing Classic.

If widgets already overlap in Classic, choose **Separate widgets**, review the result and select **Save**. The other layouts save panel positions on drop. Short, narrow or portrait, and standard windows each keep their own arrangement.

Add a sensor card, world clock or note. Select a card to change its metric, colors and graph. Apply the design, then save the layout in the top bar to keep it across restarts.

![Editing a GPU temperature card in the Classic layout](docs/widget-editor.jpg)

Pick a local image or video in the wallpaper settings. Adjust framing, brightness and motion. If the background makes labels hard to read, increase the opacity of the widget panels.

### Monitor hardware and mix audio

- Use the monitoring section in the button editor to turn a tile into a live CPU, RAM, GPU temperature or video memory readout. Available sensors depend on your hardware and drivers.
- Select a sensor in the detailed monitor to change its display. Temperature colors reflect your chosen thresholds.
- Lower the music volume while keeping the game at full volume. If an app is missing, play audio and refresh the mixer. Switch the default output between headphones and speakers. Apps with a dedicated output may keep their own routing.

[Sensor deck](docs/sensor-deck.jpg) · [Volume mixer](docs/mixer141.jpg)

### Hotkeys and macros

Assign a hotkey in the button settings, or combine actions in the macro editor. For example, switch to the Media folder, lower the volume and skip to the next track with one press. Add delays between steps when needed.

To control OBS, enable its WebSocket server and test the connection under **Settings → General**. Macros can switch scenes, toggle recording or start and stop a stream.

## Customize the Android companion

[![Landscape deck with a volume slider on the right](docs/android-landscape-en.png)](docs/android-portrait-en.png)

*Screenshots use demo data. Select the image for the portrait view.*

- **Search and shortcuts** — Type a setting name to open matching groups, or jump directly to PC, Style, Layout, Wall, Clock or Backup.
- **Separate settings** — In the layout group, enable separate settings for this PC to copy the shared profile. Switch it off to return to shared settings. Export a separate profile before forgetting its PC. Copy framing and layout between orientations and undo the copy if needed.
- **Stand test** — Compare the battery level and temperature, when available, at the start and end of a session. The reconnect count is local to this session.
- **Screen style** — Open **Settings → Theme & buttons → Screen style**. Adjust opacity and blur separately for buttons and panels. To see the blur clearly, try a detailed photo with opacity at 50%.
- **Edit buttons** — Tap the pencil. Hold and drag to reorder, or tap a button for width, icon and removal options. Use **Add button** for actions shared by your PC. Choose **Folders** to create or rename folders. Tap ✓ to finish.
- **Mobile deck** — Adding or removing buttons creates a separate layout for this PC on this device. Switch to **Sync with PC** or resume your saved mobile deck from the edit bar. Actions removed on the PC cannot run. Mobile decks are excluded from display backups and are deleted when you forget the PC.
- **Rotate** — Use the rotation button to change orientation. Configure rows, columns and the positions of sensors, playback and volume controls separately for portrait and landscape.
- **Swipe** — Swipe the deck horizontally to switch folders. Swipe vertically over the track title to adjust PC volume.
- **Personalize** — Follow the PC accent or choose a mobile theme and icon style. Import the PC wallpaper or pick a photo, GIF or video on the phone. Drag to reposition and pinch to zoom.
- **Dock the phone** — Open the clock while charging or after an idle period with the app in the foreground. Hiding the clock wallpaper pauses video playback. Tap to return.
- **Switch folders automatically** — Allow foreground app sharing on the PC. Under **Switch by active PC app**, enter a rule such as `chrome.exe=Work` to open the Work folder when Chrome is active. Match the actual folder name and use one rule per line.

### Schedule PC shutdown or sleep

1. Use a secure connection. On the PC, grant power control to the trusted device in **Settings → Mobile & QR**.
2. Tap the moon on the Android deck or open **Settings → Wake & power → Sleep timer**. If the shortcut is missing, check the permission and update both apps.
3. Choose **Shutdown** or **Sleep**. Select 15, 30, 60, 90 or 120 minutes, or enter 1–1440 minutes. Save your work and hold the start button for 1.8 seconds.
4. Tap the countdown on the deck or clock to add 10 or 30 minutes or tap **Cancel timer** once. You can also cancel from the PC dashboard or system tray.

There is one timer per PC. Only the phone that created it can edit it remotely. The timer continues on the PC when you close the phone app, lose Wi-Fi or hide the PC app in the tray. Reconnecting restores the countdown. If a cancellation is unconfirmed, check on the PC. Cancellation ends once the power request is committed to Windows.

Cancel before quitting or installing an update on the PC. Disabling the mobile server or revoking the initiating device or its power permission clears the timer. A restart clears it too. A deadline missed during suspend or a long stall near the deadline is skipped. Unsaved work can block shutdown. Timers managed by other tools or batch files remain separate and cannot be cancelled from DeckMonitor.

## Back up your settings

Export a settings backup under **Presets** on Windows to save folders, buttons, themes and layout designs. Reconnect local programs and files and re-enter the OBS password after moving to another PC.

A full restore resets settings and macros missing from the backup. Export your existing setup first and only restore files you trust. Buttons with omitted targets stay inactive until you choose an action or reconnect the file. Their dock shortcuts become empty slots. Older backups may require you to reassign some renamed buttons.

Android backups include layout, wallpaper framing, icons and app switching rules. They exclude wallpaper files and PC credentials. Pair the new device and select the wallpaper again.

## Connection and privacy

- Use **Wake** on a saved PC card to send a Wake-on-LAN packet. **Address** opens the stored address and port for editing.
- Set **This device name** on Android to identify the phone on the PC after it reconnects. **Remove device** on the PC revokes its access.
- To forget a PC, select **Remove** on the connection screen or under **Settings → Saved PCs**. Check the name and address before confirming. This stops automatic reconnection on this phone. To revoke access, also remove the phone on the PC. Pair again using a fresh QR code.
- The QR code pins the PC certificate. Keep legacy plaintext compatibility off. Scan only a code displayed on your own PC.
- Use a trusted private network. The default TCP port is **47821**. Do not forward it to the internet. If the PC address changes, retry discovery or enter the current IP and port under **Enter IP address and port**.
- If your devices already connect, leave the firewall alone. **Settings → Mobile & QR → Connection diagnostics & firewall** checks the server and app-managed rules. A missing rule does not imply a block. Other Windows rules and Wi-Fi isolation may affect access.
- If needed, approve a rule for the current executable and TCP port. Private access uses the local subnet. Public access requires one mobile IPv4 address. Rules persist after exit. Remove the public rule promptly because the address may be reassigned.
- Android tries recently verified addresses and local discovery with the original certificate pin. Copy the diagnostic report on each device for troubleshooting. It excludes IP addresses, device names and credentials. Do not post QR codes or configuration files.
- After a timeout, **Reconnect via Wi-Fi** opts this PC into a direct Wi-Fi connection outside the VPN where device policy allows it. Certificate checks still apply.
- Sharing the foreground app name and allowing lock, sleep, restart or shutdown are separate per-device permissions. Both start off. Only grant power control to trusted devices. Save your work before using it.

## Feedback

**stricks13@gmail.com**

[Bug report](mailto:stricks13@gmail.com?subject=%5BDeckMonitor%5D%5BBug%20report%5D) · [Feature request](mailto:stricks13@gmail.com?subject=%5BDeckMonitor%5D%5BFeature%20request%5D) · [General inquiry](mailto:stricks13@gmail.com?subject=%5BDeckMonitor%5D%5BGeneral%20inquiry%5D)

For bug reports, include the app version, operating system, steps to reproduce and error message. Hide QR codes and personal information in screenshots or videos.

## Build and test

For Windows, install stable Rust, Visual Studio C++ Build Tools, the Windows SDK and WebView2. Browser tests use Node.js 22 and Edge.

```sh
cargo build --locked --release
cargo test --locked
npm ci --ignore-scripts
npm test
npm run test:home
npx playwright install chromium
node tests/settings-regression.cjs
node tests/review-regression.cjs
node tests/placement.cjs
node tests/updates.cjs
```

The Windows executable is in `target/release/`. See the [Android build and test guide](mobile/README.md) for the Gradle project. The APK must be signed with your own key for installation.

## Copyright and terms of use

**You need prior permission from the copyright holder to redistribute modified versions of DeckMonitor or to sell the original or any modified version.**

Third-party components are subject to their respective licenses. See the [project credits and notices](NOTICE.md).

[Lucide and Feather icons](docs/Lucide-LICENSE.txt) · [Windows dependencies](docs/rust-dependencies.txt) · [Android library notices](mobile/android/src/main/assets/NOTICE.txt)

## Support

[Buy Me a Coffee](https://buymeacoffee.com/stricks13)
