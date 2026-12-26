package local.deckmonitor.mobile;

import android.app.*;
import android.hardware.Camera;
import android.view.*;
import android.widget.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.util.concurrent.*;

@SuppressWarnings("deprecation")
final class ScannerDialog extends Dialog implements SurfaceHolder.Callback {
    final Bridge bridge;
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    Camera camera;
    ScannerDialog(Activity a,Bridge b){
        super(a,android.R.style.Theme_Material_NoActionBar_Fullscreen);
        bridge=b;
        FrameLayout layout=new FrameLayout(a);
        SurfaceView preview=new SurfaceView(a);
        preview.getHolder().addCallback(this);
        layout.addView(preview);
        Button cancel=new Button(a);
        cancel.setText(("ko".equals(Launcher.language(a))?"PC의 QR 코드를 비추세요   ·   취소":"Point at the QR code on your PC   ·   Cancel"));
        cancel.setOnClickListener(v->dismiss());
        layout.addView(cancel,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        setContentView(layout);
        setOnDismissListener(d->release());
    }
    public void surfaceCreated(SurfaceHolder h){
        try{
            camera=Camera.open();
            Camera.Parameters p=camera.getParameters();
            if(p.getSupportedFocusModes().contains("continuous-picture"))p.setFocusMode("continuous-picture");
            camera.setParameters(p);
            camera.setPreviewDisplay(h);
            rotate();
            camera.startPreview(); next();
        }catch(Exception e){bridge.event("notice",0,"카메라를 열 수 없어요.");dismiss();}
    }
    void rotate(){
        Camera.CameraInfo info=new Camera.CameraInfo();Camera.getCameraInfo(0,info);
        camera.setDisplayOrientation((info.orientation+360-90*getWindow().getWindowManager().getDefaultDisplay().getRotation())%360);
    }
    void next(){
        if(camera==null)return;
        camera.setOneShotPreviewCallback((data,c)->{
            if(camera!=c || data==null)return;
            Camera.Size size=c.getParameters().getPreviewSize();
            worker.execute(()->{
                try {
                    LuminanceSource l=new PlanarYUVLuminanceSource(data,size.width,size.height,0,0,size.width,size.height,false);
                    String code=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(l))).getText();
                    bridge.ui(()->{if(camera==c){dismiss();bridge.event("qr",0,code);}});
                }catch(Exception e){bridge.ui(this::next);}
            });
        });
    }
    public void surfaceChanged(SurfaceHolder h,int f,int w,int height){if(camera!=null)rotate();}
    public void surfaceDestroyed(SurfaceHolder h){release();}
    void release(){if(camera!=null){camera.release();camera=null;}worker.shutdownNow();}
}
