import base64, hashlib, json, os, socket, struct, sys, urllib.request

import subprocess, ssl, pathlib, http.client, tempfile
server=None
if len(sys.argv)==1 or sys.argv[1]=='--legacy':
    exe=pathlib.Path(__file__).parent/'server/target/debug/deckmonitor-flow'
    temp=tempfile.TemporaryDirectory()
    def launch():
        args=sys.argv[1:] if len(sys.argv)>1 else ["--persist-fixture"]
        return subprocess.Popen([str(exe.resolve()),*args],cwd=temp.name,stdout=subprocess.PIPE,stdin=subprocess.PIPE,text=True)
    server=launch()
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
    def timer(stream, reader, **payload):
        send(stream,{"id":"timer-test","type":"power.timer","payload":payload})
        result=collect(reader,["power.timer.result"])["power.timer.result"]
        assert result["id"]=="timer-test"
        return result["payload"]
    schedule=dict(op="start",minutes=15,action="shutdown",revision=0)
    assert "sleepTimer" not in got["sensors.changed"]["payload"]
    assert timer(s,r,**schedule)["code"]=="permission"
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
    assert got["hello"]["payload"]["sleepTimer"]==bool(pin)
    if pin:
        assert timer(s,r,**schedule)["state"]["revision"]==1
        assert timer(s,r,**schedule)["code"]=="stale"
        assert timer(s,r,op="extend",revision=1,minutes=10)["state"]["totalMs"]==25*60000
    else:
        assert timer(s,r,**schedule)["code"]=="permission"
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
    if pin:
        active=sample["sensors.changed"]["payload"]["sleepTimer"]
        assert active["mine"] and active["revision"]==2 and 0<active["remainingMs"]<=25*60000
        assert timer(s,r,op="cancel",revision=1)["code"]=="stale"
        assert timer(s,r,op="cancel",revision=2)["state"]["outcome"]=="cancelled"
        assert timer(s,r,op="start",revision=3,minutes=1,action="sleep")["ok"]
        print("Timer persists through disconnection and resyncs in clock view OK")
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
    def request(cmd):
        server.stdin.write(cmd+"\n")
        server.stdin.flush()
        return server.stdout.readline().strip()
    if pin:
        server.stdin.write("stop\n");server.stdin.flush()
        assert server.wait(timeout=5)==0
        server=launch()
        again=json.loads(server.stdout.readline())
        assert again["pcId"]==pairing["pcId"] and again["tlsSha256"]==pin
        sock,initial=connect()
        send(sock,{"type":"auth","payload":{"token":token}})
        assert "hello" in collect(Reader(sock,initial),["hello"])
        sock.close()
        print("Server process restart, persisted port, certificate and token OK")
    assert json.loads(request("timer"))["revision"]==0
    assert request("toggle")=="toggled"
    def login(payload):
        sock,buf=connect()
        reader=Reader(sock,buf)
        send(sock,{"type":"auth","payload":payload})
        reply=collect(reader,["hello","deck.snapshot"]+(["paired"] if "pairingCode" in payload else []))
        assert "hello" in reply
        return sock,reader,reply
    first,r1,_=login({"token":token})
    second,r2,tablet=login({"pairingCode":json.loads(request("another"))["pairingCode"],"deviceName":"Tablet"})
    for stream,reader in [(first,r1),(second,r2)]:
        send(stream,{"type":"ping","payload":{"stamp":77}})
        assert collect(reader,["pong"])["pong"]["payload"]["stamp"]==77
    if pin:
        tablet_id=tablet["paired"]["payload"]["deviceId"]
        assert request("grant "+tablet_id)=="granted"
        assert timer(first,r1,**schedule)["ok"]
        assert request("try-exit")=="false"
        assert timer(second,r2,op="cancel",revision=1)["code"]=="owner"
        assert request("ungrant "+device)=="removed"
        assert json.loads(request("timer"))["outcome"]=="revoked"
        assert request("try-exit")=="true"
        assert timer(first,r1,**schedule)["code"]=="permission"
        assert timer(second,r2,op="start",revision=2,minutes=30,action="sleep")["ok"]
        assert request(tablet_id)=="revoked"
        assert not json.loads(request("timer")).get("action")
        print("Exit guard, two clients, permission withdrawal and timer revocation OK")
    history=json.loads(request("events"))
    assert len(history)<=12 and all(set(e)=={"seconds","event"} for e in history)
    assert {"PAIRED","RECONNECTED","LISTENING"}.issubset({e["event"] for e in history})
    first.close();second.close()
    if pin and os.getenv("DM_TIMER_WALL_TEST")=="1":
        # This path only runs with the local, non-Windows mock power hook.
        import time
        assert request("grant "+device)=="granted"
        stream,reader,_=login({"token":token})
        revision=json.loads(request("timer"))["revision"]
        before=time.monotonic()
        assert timer(stream,reader,op="start",revision=revision,minutes=1,action="shutdown")["ok"]
        stream.close()
        time.sleep(55)
        assert request("shutdown-count")=="0"
        while time.monotonic()-before<67 and request("shutdown-count")=="0":
            time.sleep(.25)
        assert 59.95<=time.monotonic()-before<67
        time.sleep(1)
        assert request("shutdown-count")=="1"
        assert json.loads(request("timer"))["outcome"]=="sent"
        print("Real 60-second countdown, offline phone, exactly one mock shutdown OK")
    print("Immediate stop/start, simultaneous clients and redacted events OK")
    server.stdin.write(device+"\n");server.stdin.flush()
    assert server.stdout.readline().strip()=="revoked"
    assert background(token)[0]==401
    server.stdin.write("stop\n");server.stdin.flush();server.wait(timeout=5)
print("reconnect, background, one-time QR and revocation OK", "TLS" if pin else "legacy")
