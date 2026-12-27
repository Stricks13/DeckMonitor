import base64, hashlib, json, os, socket, struct, sys, urllib.request

import subprocess, ssl, pathlib, http.client
server=None
if len(sys.argv)==1 or sys.argv[1]=='--legacy':
    exe=pathlib.Path(__file__).parent/'server/target/debug/deckmonitor-flow'
    server=subprocess.Popen([str(exe),*sys.argv[1:]],stdout=subprocess.PIPE,stdin=subprocess.PIPE,text=True)
    pairing=json.loads(server.stdout.readline())
else:
    pairing=json.loads(sys.argv[1])
pin=pairing.get('tlsSha256')
PORT=47899
def tcp():
    sock=socket.create_connection(("127.0.0.1",PORT),timeout=5)
    if pin:
        sock=ssl._create_unverified_context().wrap_socket(sock,server_hostname='deckmonitor.local')
        if hashlib.sha256(sock.getpeercert(True)).hexdigest()!=pin:
            sock.close()
            raise ValueError('pin mismatch')
    return sock

def connect():
    s=tcp()
    key=base64.b64encode(os.urandom(16)).decode()
    s.sendall((f"GET /ws/v1 HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
    data=b""
    while b"\r\n\r\n" not in data: data+=s.recv(4096)
    assert b"101" in data.split(b"\r\n")[0], data[:200]
    return s, data.split(b"\r\n\r\n",1)[1]
def send(s,obj):
    data=json.dumps(obj).encode(); mask=os.urandom(4)
    head=bytearray([0x81]); ln=len(data)
    if ln<126: head.append(0x80|ln)
    elif ln<65536: head.append(0x80|126); head+=struct.pack(">H",ln)
    else: head.append(0x80|127); head+=struct.pack(">Q",ln)
    s.sendall(bytes(head)+mask+bytes(b^mask[i%4] for i,b in enumerate(data)))
class Reader:
    def __init__(self,s,buf): self.s=s; self.buf=buf
    def msg(self):
        while True:
            while len(self.buf)<2: self.buf+=self.s.recv(65536)
            ln=self.buf[1]&0x7f; off=2
            if ln==126:
                while len(self.buf)<4: self.buf+=self.s.recv(65536)
                ln=struct.unpack(">H",self.buf[2:4])[0]; off=4
            elif ln==127:
                while len(self.buf)<10: self.buf+=self.s.recv(65536)
                ln=struct.unpack(">Q",self.buf[2:10])[0]; off=10
            while len(self.buf)<off+ln: self.buf+=self.s.recv(65536)
            payload=self.buf[off:off+ln]; self.buf=self.buf[off+ln:]
            if self.buf is not None and payload:
                try: return json.loads(payload)
                except Exception: continue
def collect(r,types,timeout_msgs=30):
    got={}
    for _ in range(timeout_msgs):
        m=r.msg(); got.setdefault(m["type"],m)
        if all(t in got for t in types): return got
    return got

# 1. unauthenticated rejected
s,buf=connect(); r=Reader(s,buf)
send(s,{"v":1,"id":"a1","type":"auth","payload":{"token":"wrong"}})
m=r.msg(); assert m["type"]=="error", m; s.close(); print("unauth rejected OK")
# 2. pairing
s,buf=connect(); r=Reader(s,buf)
send(s,{"v":1,"id":"a2","type":"auth","payload":{"token":"","pairingCode":pairing["pairingCode"],"deviceName":"테스트폰"}})
got=collect(r,["paired","hello","deck.snapshot","theme.snapshot","audio.snapshot","media.snapshot","background.changed","sensors.changed"])
for t in ["paired","hello","deck.snapshot","theme.snapshot","audio.snapshot","media.snapshot","background.changed","sensors.changed"]:
    assert t in got, (t, list(got))
device=got["paired"]["payload"]["deviceId"]
token=got["paired"]["payload"]["token"]
assert got["deck.snapshot"]["payload"]["folders"][0]["buttons"][0]["label"]=="스팀"
print("pairing+snapshots+sensors OK, bg:", got["background.changed"]["payload"]["fileName"])
assert got["sensors.changed"]["payload"]["powerAllowed"] is False
send(s,{"id":"deny","type":"power","payload":{"action":"test-only"}})
assert "권한" in collect(r,["error"])["error"]["payload"]["message"]
send(s,{"id":"echo","type":"ping","payload":{"stamp":123}})
assert collect(r,["pong"])["pong"]["payload"]["stamp"]==123
if server:
    server.stdin.write("grant "+device+"\n");server.stdin.flush()
    assert server.stdout.readline().strip()=="granted"
    send(s,{"id":"mock","type":"power","payload":{"action":"test-only"}})
    expected="ack" if pin else "error"
    assert collect(r,[expected])[expected]["payload"]["ok"]==bool(pin)
    for i in range(3):
        sample=collect(r,["sensors.changed"])["sensors.changed"]["payload"]
        if sample["powerAllowed"]==bool(pin):break
    assert sample["powerAllowed"]==bool(pin)
    assert sample.get("foreground")==("sample" if pin else None)
    print("mock per-device permissions OK")
# 3. button press + arbitrary rejected
send(s,{"v":1,"id":"b1","type":"button.press","payload":{"buttonId":"기본:0:steam"}})
got=collect(r,["ack"]); assert got["ack"]["payload"]["ok"], got
send(s,{"v":1,"id":"b2","type":"button.press","payload":{"buttonId":"../../evil"}})
got=collect(r,["error"]); assert got["error"]["payload"]["ok"] is False
print("button.press OK, arbitrary ID rejected OK")
# 4. volume
send(s,{"v":1,"id":"c1","type":"audio.master.set","payload":{"level":0.7}})
got=collect(r,["audio.changed"]); assert got["audio.changed"]["id"]=="c1"; assert abs(got["audio.changed"]["payload"]["master"]-0.7)<0.01
print("volume OK"); s.close()
# 5. token reconnect + background download
s,buf=connect(); r=Reader(s,buf)
send(s,{"v":1,"id":"a3","type":"auth","payload":{"token":token}})
got=collect(r,["hello","deck.snapshot","background.changed"])
assert "hello" in got
if server:
    assert got["hello"]["payload"]["viewUpdates"] is True
    send(s,{"v":1,"type":"client.view","payload":{"view":"clock"}})
    sample=collect(r,["sensors.changed"])
    assert "sensors.changed" in sample
    send(s,{"v":1,"type":"client.view","payload":{"view":"active"}})
    assert "audio.changed" in collect(r,["audio.changed"])
def background(auth):
    with tcp() as sock:
        header="Authorization: Bearer "+auth+"\r\n" if auth else ""
        sock.sendall(("GET /api/v1/background/file HTTP/1.1\r\nHost: localhost\r\n"+header+"\r\n").encode())
        resp=http.client.HTTPResponse(sock);resp.begin()
        return resp.status,resp.read()
assert background(token)==(200,b"<svg/>")
assert background(None)[0]==401
if server:
    server.stdin.write("solid\n");server.stdin.flush()
    assert server.stdout.readline().strip()=="solid"
    assert collect(r,["background.changed"])["background.changed"]["payload"]=={"kind":"solid","color":"#294762"}
    assert background(token)[0]==404
    print("Clock, resume and solid wallpaper OK")
s.close()
s,buf=connect()
send(s,{"v":1,"id":"reuse","type":"auth","payload":{"pairingCode":pairing["pairingCode"]}})
assert Reader(s,buf).msg()["type"]=="error"
s.close()
if server:
    server.stdin.write(device+"\n");server.stdin.flush()
    assert server.stdout.readline().strip()=="revoked"
    assert background(token)[0]==401
    server.stdin.write("stop\n");server.stdin.flush();server.wait(timeout=5)
print("reconnect, background, one-time QR and revocation OK", "TLS" if pin else "legacy")
