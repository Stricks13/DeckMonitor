// Release prose, URLs and checksums in the public description are untrusted.
// Only a signed statement can authorize a download, and never an arbitrary URL.
use base64::{engine::general_purpose::STANDARD, Engine};
use ring::signature;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::io::Read;

pub type Result<T> = std::result::Result<T, &'static str>;
const MARKER: &str = "<!-- deckmonitor-update-v1 ";
const KEY: &str = include_str!("../updates/windows.pub");
const LIMIT: usize = 96 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct Release {
    pub version: String,
    pub path: String,
    pub size: usize,
    zip_hash: String,
    dll_hash: String,
    exe_hash: String,
    offset: usize,
    packed: usize,
    unpacked: usize,
}

fn hex(s: &str, len: usize) -> bool {
    s.len() == len
        && s.bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn version(s: &str) -> Result<[u32; 3]> {
    let mut n = s.split('.');
    let mut out = [0; 3];
    for v in &mut out {
        let part = n.next().ok_or("format")?;
        if part.len() > 8
            || !part.bytes().all(|b| b.is_ascii_digit())
            || (part.len() > 1 && part.starts_with('0'))
        {
            return Err("format");
        }
        *v = part.parse().map_err(|_| "format")?;
    }
    if n.next().is_some() {
        return Err("format");
    }
    Ok(out)
}

fn decode(s: &str) -> Result<Vec<u8>> {
    STANDARD.decode(s).map_err(|_| "signature")
}

pub fn check(raw: &[u8], current: &str) -> Result<Option<Release>> {
    let doc: Value = serde_json::from_slice(raw).map_err(|_| "format")?;
    if doc["draft"] != false || doc["prerelease"] != false {
        return Err("format");
    }
    let tag = doc["tag_name"].as_str().ok_or("format")?;
    let body = doc["body"].as_str().ok_or("format")?;
    // The public release immediately preceding the updater can only signal "no update".
    if tag == "v0.22.2" && !body.contains(MARKER) && version(current)? >= [0, 22, 2] {
        return Ok(None);
    }
    let (_, suffix) = body.split_once(MARKER).ok_or("signature")?;
    if suffix.contains(MARKER) {
        return Err("signature");
    }
    let (fields, _) = suffix.split_once(" -->").ok_or("signature")?;
    let (encoded, sig) = fields.split_once(' ').ok_or("signature")?;
    let bytes = decode(encoded)?;
    signature::UnparsedPublicKey::new(&signature::RSA_PKCS1_2048_8192_SHA256, decode(KEY.trim())?)
        .verify(&bytes, &decode(sig)?)
        .map_err(|_| "signature")?;
    let data: Value = serde_json::from_slice(&bytes).map_err(|_| "format")?;
    if data["schema"] != "DeckMonitor/stable/1" || data["tag"] != tag {
        return Err("signature");
    }
    let commit = data["commit"].as_str().ok_or("format")?;
    let v = &data["windows"];
    let name = v["version"].as_str().ok_or("format")?;
    if !hex(commit, 40) || tag != format!("v{name}") {
        return Err("format");
    }
    let count = |key: &str| -> Result<usize> {
        let n = v[key].as_u64().ok_or("format")?;
        if n == 0 || n > LIMIT as u64 {
            return Err("format");
        }
        Ok(n as usize)
    };
    let hash = |key: &str| -> Result<String> {
        v[key]
            .as_str()
            .filter(|s| hex(s, 64))
            .map(str::to_owned)
            .ok_or("format")
    };
    let item = Release {
        version: name.to_owned(),
        path: format!("/Stricks13/DeckMonitor/{commit}/DeckMonitor-{name}-win64.zip"),
        size: count("size")?,
        zip_hash: hash("sha256")?,
        dll_hash: hash("loader")?,
        exe_hash: hash("exe")?,
        offset: count("offset")?,
        packed: count("packed")?,
        unpacked: count("unpacked")?,
    };
    if item.offset + item.packed > item.size {
        return Err("format");
    }
    Ok((version(name)? > version(current)?).then_some(item))
}

fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
impl Release {
    pub fn loader_matches(&self, dll: &[u8]) -> bool {
        digest(dll) == self.dll_hash
    }
    // The signer locates the sole executable's DEFLATE stream. Never extract ZIP paths.
    pub fn executable(&self, zip: &[u8]) -> Result<Vec<u8>> {
        if zip.len() != self.size || digest(zip) != self.zip_hash {
            return Err("integrity");
        }
        let compressed = zip
            .get(self.offset..self.offset + self.packed)
            .ok_or("integrity")?;
        let mut exe = Vec::new();
        flate2::read::DeflateDecoder::new(compressed)
            .take(self.unpacked as u64 + 1)
            .read_to_end(&mut exe)
            .map_err(|_| "integrity")?;
        if exe.len() != self.unpacked || !exe.starts_with(b"MZ") || digest(&exe) != self.exe_hash {
            return Err("integrity");
        }
        Ok(exe)
    }
}

pub fn replace_executable(
    exe: &std::path::Path,
    bytes: &[u8],
    previous: &str,
    launch: impl FnOnce(&std::path::Path) -> bool,
) -> Result<()> {
    use std::{fs, io::Write};
    let id = uuid::Uuid::new_v4();
    let stage = exe.with_extension(format!("{id}.tmp"));
    let backup = exe.with_extension(format!("previous-{previous}-{id}.bak"));
    let mut file = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&stage)
        .map_err(|_| "write")?;
    let written = file.write_all(bytes).and_then(|_| file.sync_all());
    drop(file);
    if written.is_err() || fs::rename(exe, &backup).is_err() {
        let _ = fs::remove_file(&stage);
        return Err("write");
    }
    // Keep the original name so existing shortcuts and Run keys remain valid.
    // A busy folder or a failed process launch must not leave a broken shortcut.
    if fs::rename(&stage, exe).is_err() {
        let _ = fs::remove_file(&stage);
        return if fs::rename(&backup, exe).is_ok() {
            Err("write")
        } else {
            Err("restore")
        };
    }
    if !launch(exe) {
        if fs::rename(exe, &stage).is_err() || fs::rename(&backup, exe).is_err() {
            return Err("restore");
        }
        let _ = fs::remove_file(stage);
        return Err("launch");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn version_order() {
        assert!(version("0.10.1").unwrap() > version("0.9.90").unwrap());
        for s in ["1.2", "v1.2.3", "1.2.3-pre", "1.2.3.4", "01.2.3", "1.+2.3"] {
            assert!(version(s).is_err());
        }
    }
    #[test]
    fn reject_unsigned() {
        let doc = |tag: &str| {
            serde_json::to_vec(&serde_json::json!({"draft":false,"prerelease":false,"tag_name":tag,"body":"Download"})).unwrap()
        };
        assert!(check(&doc("v0.22.2"), "0.23.0").unwrap().is_none());
        assert_eq!(check(&doc("v0.23.1"), "0.23.0").unwrap_err(), "signature");
    }
    #[test]
    fn signed_release() {
        let doc = include_bytes!("../updates/fixture.json");
        let item = check(doc, "0.22.1").unwrap().unwrap();
        assert!(item.path.starts_with("/Stricks13/DeckMonitor/"));
        assert!(item.loader_matches(b"dummy loader"));
        assert!(!item.loader_matches(b"unknown"));
        assert!(check(doc, &item.version).unwrap().is_none());
        assert!(check(doc, "99.0.0").unwrap().is_none());
        let mut bad = doc.to_vec();
        let offset = std::str::from_utf8(doc).unwrap().find(MARKER).unwrap() + MARKER.len();
        bad[offset] = b'A';
        assert!(check(&bad, "0.22.1").is_err());
        let mut archive = decode(include_str!("../updates/fixture.b64").trim()).unwrap();
        assert_eq!(item.executable(&archive).unwrap(), b"MZ dummy app");
        archive[0] ^= 1;
        assert_eq!(item.executable(&archive).unwrap_err(), "integrity");
    }

    #[test]
    fn replace_and_restore() {
        use std::fs;
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let exe = dir.join("Deck Monitor.exe");
        let config = dir.join("settings.json");
        fs::write(&exe, b"original").unwrap();
        fs::write(&config, b"preserve").unwrap();
        assert_eq!(
            replace_executable(&exe, b"invalid", "0.23.0", |_| false),
            Err("launch")
        );
        assert_eq!(fs::read(&exe).unwrap(), b"original");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        replace_executable(&exe, b"replacement", "0.23.0", |e| {
            e == exe && fs::read(e).unwrap() == b"replacement"
        })
        .unwrap();
        let bak = fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .find(|p| p.extension().unwrap() == "bak")
            .unwrap();
        assert_eq!(fs::read(bak).unwrap(), b"original");
        assert_eq!(fs::read(config).unwrap(), b"preserve");
        fs::remove_dir_all(dir).unwrap();
    }
}
