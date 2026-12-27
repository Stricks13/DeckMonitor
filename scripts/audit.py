"""Scan a local build or every entry in a release ZIP without printing matches."""
import re
import sys
import zipfile
from pathlib import Path

# Strata privacy162 rules, extended to handle unaligned wide strings and ZIP names.
RULES = {
    "profile": rb"(?:[a-z]:[\\/]+users[\\/]+|/(?:users|home)/)[^\\/\s\0]+[\\/]",
    "key": rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----",
    "token": rb"(?:github_pat_|gh[pousr]_|sk-)[a-z0-9_-]{24,}|bearer\s+[a-z0-9._~-]{20,}",
    "assignment": rb"""(?<![a-z])(?:api[_-]?key|secret|token|password|passwd)\s*[=:]\s*["']?[a-z0-9_+/.-]{16,}""",
}

def scan(data):
    # Strip only the interleaved NULs in UTF-16 ASCII runs. Removing every
    # NUL joins unrelated DLL strings and can manufacture token-like text.
    wide = b"\n".join(m.group().replace(b"\0", b"") for m in
                       re.finditer(rb"(?:[\x20-\x7e]\x00){4,}", data+b"\0"))
    return [k for k, rule in RULES.items() if re.search(rule, data, re.I)
            or re.search(rule, wide, re.I)]

def check(path):
    if path.suffix.lower() != ".zip":
        return scan(path.read_bytes())
    with zipfile.ZipFile(path) as z:
        if not z.namelist() or len(set(z.namelist())) != len(z.namelist()):
            return ["invalid archive"]
        hits = scan(z.comment)
        for i, entry in enumerate(z.infolist()):
            data = entry.filename.encode() + b"\n" + entry.comment + entry.extra + b"\n" + z.read(entry)
            hits.extend(f"entry {i}: {kind}" for kind in scan(data))
        return hits

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Expected one EXE or ZIP")
    findings = check(Path(sys.argv[1]))
    if findings:
        raise SystemExit(", ".join(findings))
    print("Privacy checks passed")
