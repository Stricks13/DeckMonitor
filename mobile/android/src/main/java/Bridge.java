package local.deckmonitor.mobile;

import android.app.Activity;
import android.net.nsd.*;
import android.net.*;
import android.os.*;
import android.webkit.*;
import android.view.WindowManager;
import java.net.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.security.*;
import java.security.cert.*;
import javax.net.ssl.*;
import org.json.*;
import okhttp3.*;

public final class Bridge {
    public interface CameraHost {void scan();}
    final Activity activity;
    final WebView web;
    volatile boolean destroyed;
    volatile int seq;
    volatile WebSocket socket;
    volatile OkHttpClient client;
    volatile String endpoint;
    volatile String token;
    private final AppUpdates updates;
    Bridge(Activity a, WebView w){activity=a; web=w;updates=new AppUpdates(this);}
    @JavascriptInterface public void updateRequest(int id,String action,String version){
        updates.request(id,action,version);
    }
    @JavascriptInterface public boolean copyDiagnostics(String report){
        if(report==null || report.length()>4096 || !report.startsWith("DeckMonitor Android "))return false;
        try{
            android.content.ClipboardManager clipboard=activity.getSystemService(android.content.ClipboardManager.class);
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("DeckMonitor",report));
            return true;
        }catch(RuntimeException error){return false;}
    }
    @JavascriptInterface public boolean composeFeedback(int index,boolean korean){
        String[] topics=korean ? new String[]{"오류 제보","기능 제안","일반 문의"}
                               : new String[]{"Bug report","Feature request","General inquiry"};
        if(index<0||index>=topics.length||destroyed)return false;
        try {
            String version=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionName;
            String subject="[DeckMonitor]["+topics[index]+"]";
            String body="DeckMonitor "+version+" / Android "+Build.VERSION.RELEASE+"\r\n\r\n";
            Uri uri=Uri.parse("mailto:stricks13@gmail.com?subject="+Uri.encode(subject)+"&body="+Uri.encode(body));
            activity.startActivity(new android.content.Intent(android.content.Intent.ACTION_SENDTO,uri));
            return true;
        } catch(Exception unavailable){return false;}
    }
    @JavascriptInterface public String language(){return Launcher.language(activity);}
    @JavascriptInterface public String languageChoice(){
        return activity.getSharedPreferences("display",0).getString("language","auto");
    }
    @JavascriptInterface public boolean setLanguage(String choice){
        if(!Arrays.asList("auto","en","ko").contains(choice))return false;
        return activity.getSharedPreferences("display",0).edit().putString("language",choice).commit();
    }
    void ui(Runnable r){activity.runOnUiThread(()->{if(!destroyed)r.run();});}
    void event(String type,int seq,String value){
        String safe=JSONObject.quote(value).replace("\u2028","\\u2028").replace("\u2029","\\u2029");
        ui(()->web.evaluateJavascript("window.deckEvent&&deckEvent('"+type+"',"+seq+","+safe+")",null));
    }
    // Flush pairing state before the activity can be killed. WebView localStorage
    // writes can still be pending when Android removes a background process.
    @JavascriptInterface public String loadPairings(){
        return activity.getSharedPreferences("connections",0).getString("state","");
    }
    @JavascriptInterface public boolean savePairings(String value){
        return activity.getSharedPreferences("connections",0).edit().putString("state",value).commit();
    }
    // Read coarse device metrics only while the local stand test is active.
    @JavascriptInterface public String batterySample(){
        android.content.Intent i=activity.registerReceiver(null,new android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED));
        if(i==null)return "";
        int level=i.getIntExtra(BatteryManager.EXTRA_LEVEL,-1),scale=i.getIntExtra(BatteryManager.EXTRA_SCALE,0);
        int temp=i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE,Integer.MIN_VALUE);
        if(level<0||scale<=0)return "";
        return Math.round(level*100f/scale)+"%"+(temp==Integer.MIN_VALUE?"":" · "+temp/10f+"°C");
    }
    @JavascriptInterface public boolean plugged(){
        android.content.Intent i=activity.registerReceiver(null,new android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED));
        return i!=null && i.getIntExtra(BatteryManager.EXTRA_PLUGGED,0)!=0;
    }
    @JavascriptInterface public void exportSettings(String value){ui(()->((Launcher)activity).exportSettings(value));}
    @JavascriptInterface public void display(int mode,boolean full,int brightness){
        ui(()->{
            int[] directions={10,1,0,9,8}; // FULL_SENSOR, portrait, landscape and reverse
            if(mode>=0&&mode<directions.length&&activity.getRequestedOrientation()!=directions[mode])
                activity.setRequestedOrientation(directions[mode]);
            activity.getWindow().getDecorView().setSystemUiVisibility(full?5894:0);
            WindowManager.LayoutParams lp=activity.getWindow().getAttributes();
            lp.screenBrightness=brightness<0?-1:Math.max(.02f,Math.min(1,brightness/100f));
            activity.getWindow().setAttributes(lp);
        });
    }
    @JavascriptInterface public void awake(boolean enabled){
        ui(()->{int flag=WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
            if(enabled)activity.getWindow().addFlags(flag);else activity.getWindow().clearFlags(flag);});
    }
    @JavascriptInterface public void scan(){ui(()->{if(activity instanceof CameraHost)((CameraHost)activity).scan();});}
    @JavascriptInterface public void vibrate(int ms){
        Vibrator v=(Vibrator)activity.getSystemService("vibrator");
        if(v!=null && v.hasVibrator())v.vibrate(Math.max(1,Math.min(ms,80)));
    }
    @JavascriptInterface public void wake(String mac){
        new Thread(()->{
            try(DatagramSocket s=new DatagramSocket()){
                byte[] data=new byte[102];Arrays.fill(data,0,6,(byte)255);
                String m=mac.replace(":","").replace("-","");
                if(!m.matches("[a-fA-F0-9]{12}"))throw new IOException();
                for(int i=6;i<data.length;i++){int j=i%6*2;data[i]=(byte)Integer.parseInt(m.substring(j,j+2),16);}
                s.setBroadcast(true);
                s.send(new DatagramPacket(data,data.length,InetAddress.getByName("255.255.255.255"),9));
                event("notice",0,"PC 켜기 신호를 보냈어요");
            }catch(Exception e){event("notice",0,"MAC 주소와 네트워크를 확인하세요");}
        }).start();
    }
    // Display only on the phone. Never include a local address in support data.
    @JavascriptInterface public String wifiAddress(){
        try{
            ConnectivityManager cm=activity.getSystemService(ConnectivityManager.class);
            for(Network net:cm.getAllNetworks()){
                NetworkCapabilities caps=cm.getNetworkCapabilities(net);
                if(caps==null||!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)||
                   !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN))continue;
                LinkProperties lp=cm.getLinkProperties(net);
                if(lp==null)continue;
                for(LinkAddress address:lp.getLinkAddresses()){
                    InetAddress ip=address.getAddress();
                    if(ip instanceof Inet4Address&&(ip.isSiteLocalAddress()||ip.isLinkLocalAddress()))return ip.getHostAddress();
                }
            }
        }catch(RuntimeException ignored){}
        return "";
    }
    private final ConnectivityManager.NetworkCallback networkChanges=new ConnectivityManager.NetworkCallback(){
        @Override public void onAvailable(Network network){event("network",0,"");}
        @Override public void onLost(Network network){event("network",0,"");}
    };
    void watchNetwork(){
        try{
            activity.getSystemService(ConnectivityManager.class).registerNetworkCallback(
                new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(),networkChanges);
        }catch(RuntimeException ignored){} // WebView online/resume still work.
    }

    // Older Android releases can resolve only one service at a time.
    private class Search implements NsdManager.DiscoveryListener {
        final NsdManager manager=activity.getSystemService(NsdManager.class);
        final Queue<NsdServiceInfo> queue=new ArrayDeque<>();
        boolean resolving, stopped;
        public void onStartDiscoveryFailed(String t,int c){event("discoveryFailed",0,"");finish();}
        public void onStopDiscoveryFailed(String t,int c){}
        public void onDiscoveryStarted(String t){}
        public void onDiscoveryStopped(String t){}
        public void onServiceLost(NsdServiceInfo s){}
        public synchronized void onServiceFound(NsdServiceInfo s){
            if(stopped || queue.size()>=16)return;
            queue.add(s);
            next();
        }
        synchronized void finish(){
            if(stopped)return;
            stopped=true;
            queue.clear();
            try{manager.stopServiceDiscovery(this);}catch(RuntimeException ignored){}
        }
        synchronized void next(){
            if(stopped || destroyed || resolving || queue.isEmpty())return;
            resolving=true;
            try{
                manager.resolveService(queue.remove(),new NsdManager.ResolveListener(){
                    public void onResolveFailed(NsdServiceInfo s,int code){done(null);}
                    public void onServiceResolved(NsdServiceInfo info){done(info);}
                });
            }catch(RuntimeException e){done(null);}
        }
        synchronized void done(NsdServiceInfo info){
            resolving=false;
            if(stopped || destroyed)return;
            if(info!=null)try{
                byte[] name=info.getAttributes().get("name");
                byte[] identity=info.getAttributes().get("id");
                List<InetAddress> ips=Build.VERSION.SDK_INT>=34?info.getHostAddresses():Collections.singletonList(info.getHost());
                JSONArray hosts=new JSONArray();
                for(InetAddress ip:ips)
                    if(ip instanceof Inet4Address && (ip.isSiteLocalAddress()||ip.isLinkLocalAddress()))hosts.put(ip.getHostAddress());
                if(hosts.length()>0)event("found",0,new JSONObject().put("id",identity==null?"":new String(identity,"UTF-8"))
                    .put("host",hosts.getString(0)).put("hosts",hosts).put("port",info.getPort())
                    .put("name",name==null?info.getServiceName():new String(name,"UTF-8")).toString());
            }catch(Exception ignored){}
            next();
        }
    }
    private Search search;
    @JavascriptInterface public void discover(){
        ui(()->{
            if(search!=null)search.finish();
            try{
                Search current=search=new Search();
                current.manager.discoverServices("_deckmonitor._tcp.",NsdManager.PROTOCOL_DNS_SD,current);
                new Handler(Looper.getMainLooper()).postDelayed(current::finish,4000);
            }catch(Exception e){event("discoveryFailed",0,"");}
        });
    }
    // A QR scan supplies the full SHA-256 digest of the PC's leaf certificate.
    static final class Pin implements X509TrustManager {
        final String expected;
        Pin(String pin){expected=pin;}
        public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
        public void checkClientTrusted(X509Certificate[] c,String a)throws CertificateException{throw new CertificateException();}
        public void checkServerTrusted(X509Certificate[] chain,String a)throws CertificateException{
            if(chain==null||chain.length==0)throw new CertificateException();
            chain[0].checkValidity();
            try {
                byte[] digest=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                StringBuilder hex=new StringBuilder();
                for(byte b:digest)hex.append(String.format(Locale.ROOT,"%02x",b&255));
                if(!expected.equals(hex.toString()))throw new CertificateException("PC certificate changed");
            }catch(NoSuchAlgorithmException e){throw new CertificateException(e);}
        }
    }
    static String connectionError(Throwable error){
        for(Throwable t=error;t!=null;t=t.getCause()){
            if(t instanceof CertificateExpiredException||t instanceof CertificateNotYetValidException)
                return "TLS-02 인증서 유효 기간 오류 · PC와 휴대전화의 날짜를 확인하세요";
            if(t instanceof CertificateException && "PC certificate changed".equals(t.getMessage()))
                return "TLS-01 인증서 지문 불일치 · 연결할 PC의 새 QR을 확인하세요";
            if(t instanceof SocketTimeoutException){
                for(StackTraceElement frame:t.getStackTrace()){
                    if(frame.getMethodName().equals("connectSocket"))return "NET-02A PC 포트 연결 시간 초과 · PC 주소, 서버, 방화벽과 VPN을 확인하세요";
                    if(frame.getMethodName().equals("connectTls"))return "NET-02B 보안 연결 응답 시간 초과 · PC의 모바일 연결 서버를 다시 켜세요";
                }
                return "NET-02C 서버 응답 시간 초과 · PC의 모바일 연결 상태를 확인하세요";
            }
            if(t instanceof ConnectException)return "NET-01 서버 접속 실패 · PC 서버와 포트를 확인하세요";
            if(t instanceof EOFException||t instanceof SocketException)
                return "NET-03 서버가 연결을 종료했어요 · PC 버전과 포트를 확인하세요";
        }
        if(error instanceof SSLPeerUnverifiedException)return "TLS-03 인증서 검증 실패 · 연결 대상을 확인하세요";
        if(error instanceof SSLException)return "TLS-04 암호화 연결 중단 · PC 서버의 호환 모드를 끄고 다시 시도하세요";
        return "NET-04 연결 실패 · "+error.getClass().getSimpleName();
    }
    @JavascriptInterface public synchronized void open(int id,String host,int port,String pin,boolean legacy){
        startSocket(id,host,port,pin,legacy,false);
    }
    @JavascriptInterface public synchronized void openWifi(int id,String host,int port,String pin){
        startSocket(id,host,port,pin,false,true);
    }
    private void startSocket(int id,String host,int port,String pin,boolean legacy,boolean direct){
        disconnect();seq=id;
        try{
            if(!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")||port<1024||port>65535)throw new IOException();
            InetAddress ip=InetAddress.getByName(host);
            if(!ip.isSiteLocalAddress()&&!ip.isLinkLocalAddress())throw new IOException();
            OkHttpClient.Builder b=new OkHttpClient.Builder().proxy(java.net.Proxy.NO_PROXY).followRedirects(false)
                .followSslRedirects(false).pingInterval(15,TimeUnit.SECONDS).connectTimeout(8,TimeUnit.SECONDS);
            if(direct){
                ConnectivityManager cm=(ConnectivityManager)activity.getSystemService("connectivity");
                Network wifi=null;
                for(Network net:cm.getAllNetworks()){
                    NetworkCapabilities caps=cm.getNetworkCapabilities(net);
                    if(caps!=null&&caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        &&caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)){
                        wifi=net;break;
                    }
                }
                if(wifi==null){event("close",id,"NET-05 사용 가능한 Wi-Fi가 없어요 · Wi-Fi 연결과 VPN 정책을 확인하세요");return;}
                b.socketFactory(wifi.getSocketFactory());
            }
            if(!legacy){
                if(!pin.matches("[0-9a-f]{64}"))throw new CertificateException();
                Pin trust=new Pin(pin);
                SSLContext ctx=SSLContext.getInstance("TLS");
                ctx.init(null,new TrustManager[]{trust},null);
                b.sslSocketFactory(ctx.getSocketFactory(),trust).hostnameVerifier((h,session)->host.equals(h));
            }else if(!pin.isEmpty())throw new CertificateException();
            client=b.build();
            endpoint=(legacy?"http":"https")+"://"+host+":"+port;
            socket=client.newWebSocket(new Request.Builder().url(endpoint+"/ws/v1").build(),new WebSocketListener(){
                public void onOpen(WebSocket s,Response r){event("open",id,"");}
                public void onMessage(WebSocket s,String m){event("message",id,m);}
                public void onClosing(WebSocket s,int code,String reason){s.close(1000,null);event("close",id,"연결 종료");}
                public void onFailure(WebSocket s,Throwable t,Response r){
                    event("close",id,connectionError(t));
                }
            });
        }catch(Exception e){event("close",id,"PC 주소 또는 인증서 오류");}
    }
    @JavascriptInterface public synchronized void send(int id,String data){if(id==seq&&socket!=null)socket.send(data);}
    @JavascriptInterface public synchronized void authorize(int id,String t){if(id==seq&&t.matches("[a-f0-9]{64}"))token=t;}
    @JavascriptInterface public boolean wifi(){
        ConnectivityManager m=(ConnectivityManager)activity.getSystemService("connectivity");
        NetworkCapabilities c=m.getNetworkCapabilities(m.getActiveNetwork());
        return c!=null&&c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
    }
    // Tauri owns its WebViewClient. Transfer chunks on the bridge only in that build.
    @JavascriptInterface public void fetchWall(int id){
        new Thread(()->{
            try(Response response=getWall(id);InputStream in=response.body().byteStream()){
                byte[] buf=new byte[49152];
                int n;
                while((n=in.read(buf))!=-1 && id==seq && !destroyed){
                    event("chunk",id,android.util.Base64.encodeToString(buf,0,n,android.util.Base64.NO_WRAP));
                }
                event("end",id,"");
            }catch(Exception ex){event("end",id,"다운로드 실패");}
        }).start();
    }
    WebResourceResponse wall(WebResourceRequest req)throws Exception{
        int id=Integer.parseInt(req.getUrl().getLastPathSegment());
        Response r=getWall(id);
        return new WebResourceResponse("application/octet-stream",null,200,"OK",Collections.singletonMap("Cache-Control","no-store"),r.body().byteStream());
    }
    Response getWall(int id)throws Exception{
        Request.Builder b;OkHttpClient c;
        synchronized(this){
            if(token==null||client==null||id!=seq)throw new IOException();
            b=new Request.Builder().url(endpoint+"/api/v1/background/file").header("Authorization","Bearer "+token);
            c=client;
        }
        Response r=c.newCall(b.build()).execute();
        if(!r.isSuccessful()||r.body()==null){r.close();throw new IOException();}
        return r;
    }
    @JavascriptInterface public synchronized void disconnect(){
        token=null;
        if(socket!=null)socket.cancel();
        if(client!=null){client.dispatcher().cancelAll();client.connectionPool().evictAll();}
        socket=null;client=null;
    }
    void close(){
        destroyed=true;
        if(search!=null)search.finish();
        try{activity.getSystemService(ConnectivityManager.class).unregisterNetworkCallback(networkChanges);}
        catch(RuntimeException ignored){}
        updates.close();
        disconnect();
    }
}
