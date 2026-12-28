"""Verify the signed release and stage only missing files for GitHub Assets."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = r"(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}"
MARKER = "<!-- deckmonitor-update-v1 "


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def signed_manifest(release, tag):
    require(re.fullmatch("v" + VERSION, tag) and release["tag_name"] == tag,
            "Invalid or mismatched stable tag")
    require(release["draft"] is False and release["prerelease"] is False,
            "Only public stable releases can be attached")
    body = release["body"]
    require(body.count(MARKER) == 1, "Expected one signed release marker")
    match = re.search(re.escape(MARKER) + r"(\S+) (\S+) -->", body)
    require(match, "Malformed release marker")
    payload, signature = (base64.b64decode(v, validate=True) for v in match.groups())
    with tempfile.TemporaryDirectory() as tmp:
        pub = Path(tmp) / "key.der"
        sig = Path(tmp) / "signature"
        pub.write_bytes(base64.b64decode((ROOT / "updates/android.pub").read_bytes()))
        sig.write_bytes(signature)
        subprocess.run(["openssl", "dgst", "-sha256", "-keyform", "DER", "-verify",
                        str(pub), "-signature", str(sig)], input=payload, check=True)
    data = json.loads(payload)
    require(data["schema"] == "DeckMonitor/stable/1" and data["tag"] == tag,
            "Signed tag or schema mismatch")
    require(re.fullmatch("[0-9a-f]{40}", data["commit"]) and data["commit"] != "0"*40,
            "Missing download commit")
    require(data["windows"]["version"] == tag[1:], "Unexpected Windows version")
    return data


def artifacts(data):
    result = {}
    for platform, suffix in (("windows", "win64.zip"), ("android", "android.apk")):
        info = data[platform]
        require(re.fullmatch(VERSION, info["version"]), "Invalid release version")
        require(re.fullmatch("[0-9a-f]{64}", info["sha256"]), "Invalid SHA-256")
        require(type(info["size"]) is int and 0 < info["size"] <= 96*1024*1024, "Invalid size")
        name = "DeckMonitor-" + info["version"] + "-" + suffix
        result[name] = (info["size"], info["sha256"])
    checksums = "".join(f"{digest}  {name}\n" for name, (_, digest) in result.items()).encode()
    result["SHA256SUMS-" + data["windows"]["version"] + ".txt"] = (
        len(checksums), hashlib.sha256(checksums).hexdigest())
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tag")
    parser.add_argument("metadata", type=Path)
    parser.add_argument("destination", type=Path, nargs="?")
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    require(args.verify != bool(args.destination), "Specify a fresh destination or --verify")
    release = json.loads(args.metadata.read_bytes())
    data = signed_manifest(release, args.tag)
    existing = {a["name"]: a for a in release["assets"]}
    if args.destination:
        args.destination.mkdir()
    for name, (size, digest) in artifacts(data).items():
        if name in existing:
            asset = existing[name]
            require(asset["state"] == "uploaded" and asset["size"] == size and
                    asset.get("digest") == "sha256:" + digest, "Unexpected existing file: " + name)
            print("Verified GitHub asset", name)
            continue
        require(not args.verify, "Missing release file: " + name)
        url = f"https://raw.githubusercontent.com/Stricks13/DeckMonitor/{data['commit']}/{name}"
        dest = args.destination / name
        subprocess.run(["curl", "--fail", "--silent", "--show-error", "--retry", "3",
                        "--max-time", "120", "--max-filesize", str(size),
                        "--output", str(dest), url], check=True)
        require(dest.stat().st_size == size and hashlib.sha256(dest.read_bytes()).hexdigest() == digest,
                "Downloaded file does not match release: " + name)
        print("Verified download", name)


if __name__ == "__main__":
    main()
