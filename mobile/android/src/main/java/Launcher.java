package local.deckmonitor.mobile;

import android.app.*;
import android.content.Intent;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.widget.*;
import android.content.pm.PackageManager;
import java.io.*;

public class Launcher extends Activity implements Bridge.CameraHost {
    static String language(android.app.Activity a) {
        String choice=a.getSharedPreferences("display",0).getString("language","auto");
        return "auto".equals(choice) ? a.getResources().getConfiguration().getLocales().get(0).getLanguage() : choice;
    }
    WebView web;
    Bridge bridge;
    ScannerDialog scanner;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xff101736);
        getWindow().setNavigationBarColor(0xff101736);
        notice(("ko".equals(Launcher.language(Launcher.this))?"DeckMonitor  ·  시작 중…":"DeckMonitor  ·  Starting…"),false);
        getWindow().getDecorView().post(this::start);
    }

    void notice(String msg,boolean retry) {
        Button b=new Button(this);
        b.setBackgroundColor(0xff101736);
        b.setTextColor(0xff85e9dc);
        b.setText(msg+(retry?("ko".equals(Launcher.language(Launcher.this))?"\nAndroid System WebView 업데이트 후 눌러서 다시 시도":"\nUpdate Android System WebView, then tap to retry"):""));
        if(retry)b.setOnClickListener(v->recreate());
        setContentView(b);
    }

    void start() {
        if(isFinishing()||isDestroyed())return;
        try {
            web=new WebView(this);
            web.setBackgroundColor(0xff101736);
            WebSettings s=web.getSettings();
            s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
            s.setAllowFileAccess(false); s.setAllowContentAccess(false);
            s.setMediaPlaybackRequiresUserGesture(false);
            web.setWebChromeClient(new WebChromeClient(){
                @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> result,FileChooserParams params){
                    if(picker!=null)picker.onReceiveValue(null);
                    picker=result;
                    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                    String[] types=params.getAcceptTypes();
                    if(types.length>0 && !types[0].isEmpty())i.putExtra(Intent.EXTRA_MIME_TYPES,types);
                    try {startActivityForResult(i,21);}catch(Exception e){picker=null;result.onReceiveValue(null);}
                    return true;
                }
            });
            bridge=new Bridge(this,web);
            bridge.watchNetwork();
            web.addJavascriptInterface(bridge,"DeckNative");
            web.setWebViewClient(new WebViewClient(){
                @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
                @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                    String url=r.getUrl().toString();
                    try {
                        for(String f:new String[]{"index.html","app.js","diagnostics.js","recovery.js","mobile-deck.js","updates.js","feedback.js","language.js","native.js","symbols.js","studio.js","studio.css","sleep-timer.js","sleep-timer.css","bay.png"}){
                            if(url.equals("https://deck.invalid/"+f))
                                return new WebResourceResponse(f.endsWith("png")?"image/png":f.endsWith("js")?"application/javascript":f.endsWith("css")?"text/css":"text/html","UTF-8",getAssets().open(f));
                        }
                        if(url.startsWith("https://deck.invalid/wall/"))return bridge.wall(r);
                    }catch(Exception ignored){}
                    return new WebResourceResponse("text/plain","UTF-8",404,"Unavailable",null,null);
                }
                @Override public void onPageFinished(WebView v,String url){
                    v.evaluateJavascript("typeof diagnostics==='object' && typeof recovery==='object' && typeof mobileDeck==='object' && typeof window.deckEvent==='function' && typeof document.getElementById('demoBtn').onclick==='function'",
                        ready->{if(!"true".equals(ready)&&!isDestroyed())notice(("ko".equals(Launcher.language(Launcher.this))?"화면 초기화 실패 · WebView 호환성을 확인하세요.":"Screen initialization failed. Check WebView compatibility."),true);});
                }
                @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail d){
                    notice(("ko".equals(Launcher.language(Launcher.this))?"화면 프로세스가 중지됐어요.":"The display process stopped."),true);return true;
                }
            });
            setContentView(web);
            web.loadUrl("https://deck.invalid/index.html");
        } catch(Throwable t){notice(("ko".equals(Launcher.language(Launcher.this))?"시작 실패 · ":"Startup failed · ")+t.getClass().getSimpleName(),true);}
    }

    ValueCallback<Uri[]> picker;
    String backup;
    void exportSettings(String data){
        if(backup!=null||data.length()>4000000)return;
        backup=data;
        try {startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE,"DeckMonitor.json"),22);}
        catch(Exception e){backup=null;bridge.event("notice",0,"파일 앱을 열 수 없어요");}
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(code==21&&picker!=null){
            ValueCallback<Uri[]> cb=picker;picker=null;
            cb.onReceiveValue(uri==null?null:new Uri[]{uri});
        }
        if(code==22){
            final String value=backup; backup=null;
            final Uri dest=uri;
            if(value!=null&&dest!=null)new Thread(()->{
                try(OutputStream out=getContentResolver().openOutputStream(dest,"wt")){
                    out.write(value.getBytes("UTF-8"));
                }catch(Exception e){bridge.event("notice",0,"저장 실패");return;}
                bridge.event("notice",0,"설정을 저장했어요");
            }).start();
        }
    }
    public void scan(){
        if(checkSelfPermission(android.Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{android.Manifest.permission.CAMERA},12);
        else {scanner=new ScannerDialog(this,bridge); scanner.show();}
    }
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] results){
        if(code==12 && results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)scan();
        else if(bridge!=null)bridge.event("notice",0,"QR 스캔은 카메라 권한이 필요해요. 설정에서 허용해 주세요.");
    }
    @Override protected void onResume(){
        super.onResume();
        if(bridge!=null)bridge.event("resume",0,"");
    }
    @Override protected void onPause(){if(scanner!=null)scanner.dismiss();super.onPause();}
    @Override protected void onDestroy(){
        if(bridge!=null)bridge.close();
        if(web!=null){web.removeJavascriptInterface("DeckNative");web.destroy();}
        super.onDestroy();
    }
}
