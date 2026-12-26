package local.deckmonitor.mobile;

import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.security.cert.CertificateFactory;
import java.nio.file.*;
import javax.net.ssl.*;
import okhttp3.*;
import java.util.concurrent.*;
public final class PinTest {
 public static void main(String[] args)throws Exception{
    String pin=args[0], code=args[1];
    Bridge.Pin trust=new Bridge.Pin(pin);
    SSLContext ctx=SSLContext.getInstance("TLS");
    ctx.init(null,new TrustManager[]{trust},null);
    OkHttpClient client=new OkHttpClient.Builder().sslSocketFactory(ctx.getSocketFactory(),trust)
      .hostnameVerifier((h,s)->h.equals("127.0.0.1")).build();
    BlockingQueue<String> q=new LinkedBlockingQueue<>();
    WebSocket ws=client.newWebSocket(new Request.Builder().url("https://127.0.0.1:47899/ws/v1").build(),new WebSocketListener(){
      public void onOpen(WebSocket s,Response r){
        try{
          new Bridge.Pin("wrong").checkServerTrusted(new X509Certificate[]{(X509Certificate)r.handshake().peerCertificates().get(0)},"EC");
          q.add("accepted wrong pin");return;
        }catch(CertificateException ok){}
        s.send("{\"type\":\"auth\",\"payload\":{\"pairingCode\":\""+code+"\"}}");
      }
      public void onMessage(WebSocket s,String text){q.add(text);}
      public void onFailure(WebSocket s,Throwable t,Response r){q.add(t.toString());}
    });
    try{
      for(String expected:new String[]{"paired","hello","deck.snapshot"}){
        String x=q.poll(8,TimeUnit.SECONDS);
        if(x==null||!x.contains("\"type\":\""+expected+"\""))throw new AssertionError(expected+" missing");
      }
      System.out.println("OkHttp pin mismatch rejected, WSS handshake, pairing and snapshots passed");
    } finally {ws.cancel();client.dispatcher().executorService().shutdownNow();}
 }
}
