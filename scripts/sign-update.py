"""Create the authenticated HTML comment for an official GitHub release."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import struct
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def b64(data):
    return base64.b64encode(data).decode("ascii")


def version(name):
    if not re.fullmatch(r"(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}", name):
        raise ValueError("Use stable version numbers")
    return name


def artifact(path, name):
    if not 0 < path.stat().st_size <= 96 * 1024 * 1024:
        raise ValueError("Invalid size")
    return dict(version=version(name), sha256=sha(path.read_bytes()), size=path.stat().st_size)


def windows_zip(path, name):
    info = artifact(path, name)
    with ZipFile(path) as z:
        if len(set(z.namelist())) != len(z.namelist()) or z.testzip():
            raise ValueError("Damaged ZIP")
        item = z.getinfo("DeckMonitor.exe")
        if item.compress_type != ZIP_DEFLATED or item.file_size > 96*1024*1024:
            raise ValueError("Use DEFLATE for DeckMonitor.exe")
        with path.open("rb") as stream:
            stream.seek(item.header_offset + 26)
            lengths = struct.unpack("<HH", stream.read(4))
        info.update(loader=sha(z.read("WebView2Loader.dll")), exe=sha(z.read(item)),
                    offset=item.header_offset + 30 + sum(lengths),
                    packed=item.compress_size, unpacked=item.file_size)
    return info


def sign(key, commit, pc, android):
    if not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("Expected the full download commit")
    for file, args in (("windows.pub", ["rsa", "-RSAPublicKey_out"]), ("android.pub", ["pkey", "-pubout"])):
        public = subprocess.check_output(["openssl", *args, "-in", str(key), "-outform", "DER"], stderr=subprocess.DEVNULL)
        if b64(public) != (ROOT / "updates" / file).read_text().strip():
            raise ValueError("Key does not match the app")
    data = dict(schema="DeckMonitor/stable/1", tag="v"+pc["version"], commit=commit,
                windows=pc, android=android)
    msg = json.dumps(data, separators=(",", ":"), sort_keys=True).encode()
    sig = subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", str(key)], input=msg)
    return "<!-- deckmonitor-update-v1 " + b64(msg) + " " + b64(sig) + " -->"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key", type=Path, required=True)
    parser.add_argument("--downloads", type=Path, required=True, help="Checked-out download branch")
    args = parser.parse_args()
    if args.key.resolve().is_relative_to(ROOT) or args.key.resolve().is_relative_to(args.downloads.resolve()):
        parser.error("Keep the private key outside both repositories")
    def git(*command):
        return subprocess.check_output(["git", "-C", str(args.downloads), *command], text=True).strip()
    version_pc = json.loads((ROOT/"tauri.conf.json").read_text())["version"]
    config = (ROOT/"mobile/android/build.gradle").read_text()
    version_apk = re.search(r"versionName '([.0-9]+)'", config)[1]
    code = int(re.search(r"versionCode (\d+)", config)[1])
    pc = args.downloads/f"DeckMonitor-{version_pc}-win64.zip"
    apk = args.downloads/f"DeckMonitor-{version_apk}-android.apk"
    commit = git("rev-parse", "HEAD")
    for file in [pc, apk]:
        if file.is_symlink() or git("rev-parse",commit+":"+file.name)!=git("hash-object",file.name):
            parser.error("The files must match the committed downloads")
    subprocess.run(["apksigner","verify",str(apk)],check=True)
    meta = subprocess.check_output(["aapt","dump","badging",str(apk)],text=True).splitlines()[0]
    if not all(s in meta for s in ["name='local.deckmonitor.mobile.recovery'",f"versionCode='{code}'",f"versionName='{version_apk}'"]):
        parser.error("Android package/version mismatch")
    win=windows_zip(pc,version_pc)
    with ZipFile(pc) as z:
        if not z.read("DeckMonitor.exe").startswith(b"MZ"): parser.error("Missing Windows executable")
    print(sign(args.key,commit,win,dict(artifact(apk, version_apk),code=code)))


if __name__ == "__main__":
    main()
