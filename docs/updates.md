# DeckMonitor updates

## For users

Install the first updater-enabled release manually. Keep the Windows executable and WebView2Loader.dll together in a writable folder. To reach the updater on Android before pairing, scroll down to **App updates** on the connection screen.

**Settings → Updates** checks the latest stable GitHub release while the app is open. The first automatic check starts about ten seconds after launch. Successful checks are spaced a day apart. A failed check can retry after three hours. **Check now** works independently of both timers. Turning off the daily check also disables automatic downloads. GitHub sees normal HTTPS connection information, including your IP address. No deck configuration, PC address list or pairing credentials are included in the request.

- Automatic downloads are optional and off by default. Downloads can use mobile data. Check and download again if the app was closed before installation.
- Save edits first. On Windows, select **Install and restart** and confirm. The previous executable is saved alongside the new one as a file ending in .bak. If the replacement fails to launch, the app attempts to restore the previous executable. If the app launches but later crashes, quit it and restore the backup manually. A changed WebView2 loader requires a full ZIP upgrade.
- On Android, choose **Install**. If prompted, allow installation from DeckMonitor, return and tap Install again. The Android installer asks for final confirmation. On managed devices installation may be restricted. Do not uninstall the previous app to solve a signature mismatch.
- A failed signature or hash check stops installation. Check the official release and network before retrying. For release notes use the GitHub button.

## For maintainers

The client reads the public GitHub latest-release API for Stricks13/DeckMonitor. The metadata is a signed HTML comment in the release body. Links in human-readable text never select an installer. Raw downloads derive from the signed immutable download commit. The last release before the updater, v0.22.2, can only indicate that no upgrade is available.

1. Bump Cargo, Tauri, the desktop frontend and package versions together. Increment the Android version code and update its version name and frontend when shipping an Android change. The tag is the Windows version prefixed with v. Keep the Android app ID and signing identity unchanged. For a desktop-only release, include the unchanged APK in the new download commit.
2. Build and verify both platforms. The Windows ZIP must contain a DEFLATE-compressed DeckMonitor.exe and WebView2Loader.dll at its root. Include notices and instructions. Use the existing DeckMonitor-<version>-win64.zip and DeckMonitor-<version>-android.apk file naming convention. Include SHA-256 checksums in the downloads branch. Verify that the ZIP and APK match the intended source and prior signing identity before signing.
3. Commit the download files to a separate downloads branch and verify the published bytes. Keep the update-signing RSA private key outside both checkouts. Back it up securely offline before the first public distribution. Losing the key requires a new manual installation to establish trust. This is separate from the Android app signing key and Windows Authenticode.
4. From the source root, run the following command with Python 3.9+, Git, OpenSSL, apksigner and aapt available. Keep the public key files in updates/ unchanged.

```sh
python scripts/sign-update.py --downloads /path/to/download-checkout --key /private/path/deckmonitor-updates.pem
```

5. Append the single output line to the matching GitHub release description outside code fences. Preserve the line when editing notes. Verify the tag, latest release API response, signature and both downloads. A release missing the signed line is refused. The fixture files in updates/ are for automated tests only.

The Windows client checks the signed ZIP hash, reads only the signed byte range for the executable, bounds decompression and verifies the executable and installed loader hashes. Android also checks package name, signing certificate and increasing version code before passing the APK to the system installer.
