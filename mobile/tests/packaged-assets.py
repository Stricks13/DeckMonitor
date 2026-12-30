"""Check the Android WebView path, not just files served by a test web server."""
import pathlib, re, sys, zipfile

root = pathlib.Path(__file__).resolve().parents[1]
source = (root / 'android/src/main/java/Launcher.java').read_text()
allowed = set(re.findall(r'"([^"]+)"', re.search(r'for\(String f:new String\[\]\{([^}]+)',source)[1]))
html = (root / 'ui/index.html').read_text()
required = set(re.findall(r'<(?:link|script) [^>]*(?:href|src)="([^"]+)"',html)) | {'index.html', 'bay.png'}
assert not required - allowed, f'WebView rejects {required - allowed}'
if len(sys.argv)>1:
    with zipfile.ZipFile(sys.argv[1]) as apk:
        dex = b''.join(apk.read(path) for path in apk.namelist() if path.endswith('.dex'))
        for name in required:
            assert name.encode() in dex, f'{name} not in WebView binary'
            path = root / 'ui' / name
            if not path.exists():
                path = root.parent / 'ui' / name
            assert apk.read('assets/'+name) == path.read_bytes(), f'{name} differs from current source'
print('WebView asset checks passed',len(required))
