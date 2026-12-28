package local.deckmonitor.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import okhttp3.*;
import org.json.JSONObject;

final class AppUpdates {
    private static final String MARKER="<!-- deckmonitor-update-v1 ";
    private static final String API="https://api.github.com/repos/Stricks13/DeckMonitor/releases/latest";
    private static final String SITE="https://github.com/Stricks13/DeckMonitor/releases/latest";
    private static final OkHttpClient HTTP=new OkHttpClient.Builder().followRedirects(false)
        .followSslRedirects(false).connectTimeout(10,TimeUnit.SECONDS).readTimeout(20,TimeUnit.SECONDS)
        .callTimeout(180,TimeUnit.SECONDS).build();
    private final Bridge bridge;
    private final Activity app;
    private final AtomicBoolean busy=new AtomicBoolean();
    private volatile Call call;
    private JSONObject offer;
    private String url;

    AppUpdates(Bridge b){bridge=b; app=b.activity;}
    void close(){Call current=call;if(current!=null)current.cancel();}

    private static class Problem extends Exception {Problem(String code){super(code);}}
    private static void require(boolean ok,String code)throws Problem{if(!ok)throw new Problem(code);}
    private static byte[] read(InputStream in,int limit,OutputStream out)throws Exception{
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        byte[] buf=new byte[32768];
        for(int n;(n=in.read(buf))!=-1;){
            limit-=n;
            require(limit>=0,"integrity");
            digest.update(buf,0,n);
            if(out!=null)out.write(buf,0,n);
        }
        return digest.digest();
    }
    private byte[] get(String address,int limit,OutputStream out)throws Exception{
        Call pending=HTTP.newCall(new Request.Builder().url(address).header("User-Agent","DeckMonitor-Updater").build());
        call=pending;
        try {
            require(!bridge.destroyed,"network");
            try(Response response=pending.execute()){
                require(response.code()!=403&&response.code()!=429,"rate");
                require(response.code()==200&&response.body()!=null,"network");
                return read(response.body().byteStream(),limit,out);
            }
        }finally{call=null;}
    }
    private static boolean newer(String version,String current)throws Problem{
        String pattern="(0|[1-9][0-9]{0,7})([.](0|[1-9][0-9]{0,7})){2}";
        require(version.matches(pattern)&&current.matches(pattern),"format");
        String[] left=version.split("[.]"),right=current.split("[.]");
        for(int i=0;i<3;i++){
            int d=Integer.parseInt(left[i])-Integer.parseInt(right[i]);
            if(d!=0)return d>0;
        }
        return false;
    }
    private JSONObject check()throws Exception{
        ByteArrayOutputStream buf=new ByteArrayOutputStream();
        get(API,512*1024,buf);
        JSONObject doc=new JSONObject(buf.toString("UTF-8"));
        require(!doc.getBoolean("draft")&&!doc.getBoolean("prerelease"),"format");
        String body=doc.getString("body"),tag=doc.getString("tag_name");
        int start=body.indexOf(MARKER);
        if(start<0&&tag.equals("v0.22.2")){offer=null;return state("current");}
        int end=body.indexOf(" -->",start+MARKER.length());
        require(start>=0&&start==body.lastIndexOf(MARKER)&&end>start+MARKER.length(),"signature");
        String[] parts=body.substring(start+MARKER.length(),end).split(" ",-1);
        require(parts.length==2,"signature");
        byte[] msg=Base64.decode(parts[0],Base64.DEFAULT);
        buf.reset();
        try(InputStream in=app.getAssets().open("android.pub")){read(in,2048,buf);}
        PublicKey key=KeyFactory.getInstance("RSA").generatePublic(
            new X509EncodedKeySpec(Base64.decode(buf.toByteArray(),Base64.DEFAULT)));
        Signature verifier=Signature.getInstance("SHA256withRSA");
        verifier.initVerify(key);
        verifier.update(msg);
        require(verifier.verify(Base64.decode(parts[1],Base64.DEFAULT)),"signature");
        JSONObject release=new JSONObject(new String(msg,StandardCharsets.UTF_8));
        require("DeckMonitor/stable/1".equals(release.getString("schema"))&&tag.equals(release.getString("tag"))
            &&tag.equals("v"+release.getJSONObject("windows").getString("version")),"signature");
        String sha=release.getString("commit");
        JSONObject apk=release.getJSONObject("android");
        long size=apk.getLong("size");
        require(sha.matches("[a-f0-9]{40}")&&apk.getString("sha256").matches("[a-f0-9]{64}")&&
            size>0&&size<=96*1024*1024,"format");
        PackageInfo local=app.getPackageManager().getPackageInfo(app.getPackageName(),0);
        String version=apk.getString("version");
        if(!newer(version,local.versionName)||apk.getLong("code")<=local.versionCode){
            offer=null;
            return state("current");
        }
        url="https://raw.githubusercontent.com/Stricks13/DeckMonitor/"+sha+"/DeckMonitor-"+version+"-android.apk";
        offer=apk;
        return state("available");
    }
    private JSONObject state(String name)throws Exception{
        JSONObject result=new JSONObject().put("state",name);
        if(offer!=null)result.put("version",offer.getString("version")).put("size",offer.getInt("size"));
        return result;
    }
    private void verify(File file,byte[] digest)throws Exception{
        StringBuilder hex=new StringBuilder();
        for(byte b:digest)hex.append(Integer.toHexString((b&255)|256).substring(1));
        require(file.length()==offer.getInt("size")&&hex.toString().equals(offer.getString("sha256")),"integrity");
        PackageManager pm=app.getPackageManager();
        PackageInfo installed=pm.getPackageInfo(app.getPackageName(),PackageManager.GET_SIGNATURES);
        PackageInfo next=pm.getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        require(next!=null&&app.getPackageName().equals(next.packageName)&&
            next.versionCode>installed.versionCode&&next.versionCode==offer.getLong("code")&&
            offer.getString("version").equals(next.versionName)&&installed.signatures!=null&&
            installed.signatures.length>0&&Arrays.equals(installed.signatures,next.signatures),"integrity");
    }
    private JSONObject run(String action,String version)throws Exception{
        if("check".equals(action))return check();
        if("releases".equals(action)){
            app.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(SITE)));
            return state("opened");
        }
        require(offer!=null&&offer.getString("version").equals(version),"stale");
        File dest=UpdateProvider.file(app);
        if("download".equals(action)){
            File tmp=File.createTempFile("update-",".apk",app.getCacheDir());
            try{
                byte[] digest;
                try(FileOutputStream out=new FileOutputStream(tmp)){digest=get(url,offer.getInt("size"),out);}
                verify(tmp,digest);
                require(tmp.renameTo(dest),"write");
                return state("ready");
            }finally{tmp.delete();}
        }
        require("install".equals(action)&&dest.isFile(),"stale");
        try(FileInputStream in=new FileInputStream(dest)){verify(dest,read(in,offer.getInt("size"),null));}
        require(!bridge.destroyed&&!app.isFinishing()&&app.hasWindowFocus(),"busy");
        if(Build.VERSION.SDK_INT>=26&&!app.getPackageManager().canRequestPackageInstalls()){
            app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:"+app.getPackageName())));
            return state("permission");
        }
        app.startActivity(new Intent(Intent.ACTION_VIEW)
            .setDataAndType(UpdateProvider.uri(app),UpdateProvider.MIME)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        return state("installer");
    }
    private void reply(int id,JSONObject data,String error){
        String json=data==null?"null":data.toString();
        String js="window.deckUpdateResult&&window.deckUpdateResult("+id+","+json+","+JSONObject.quote(error)+")";
        bridge.ui(()->bridge.web.evaluateJavascript(js,null));
    }
    void request(int id,String action,String version){
        if(!busy.compareAndSet(false,true)){reply(id,null,"busy");return;}
        new Thread(()->{
            JSONObject data=null;
            String error="";
            try{data=run(action,version);}
            catch(Problem e){error=e.getMessage();}
            catch(GeneralSecurityException e){error="signature";}
            catch(IOException e){error="network";}
            catch(Exception e){error="install".equals(action)?"launch":"format";}
            finally{busy.set(false);}
            reply(id,data,error);
        },"DeckMonitor update").start();
    }
}
