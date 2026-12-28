package local.deckmonitor.mobile;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

// One read-only, app-private APK. No path or filename is taken from the caller.
public final class UpdateProvider extends ContentProvider {
    static final String MIME = "application/vnd.android.package-archive";
    static File file(Context c){ return new File(c.getCacheDir(), "deckmonitor-update.apk"); }
    static Uri uri(Context c){ return Uri.parse("content://"+c.getPackageName()+".update/DeckMonitor.apk"); }
    private void check(Uri u){ if(!uri(getContext()).equals(u)) throw new IllegalArgumentException(); }
    @Override public boolean onCreate(){ return true; }
    @Override public String getType(Uri u){ check(u); return MIME; }
    @Override public ParcelFileDescriptor openFile(Uri u,String mode) throws FileNotFoundException {
        check(u);
        if(!"r".equals(mode)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u,String[] columns,String where,String[] args,String order){
        check(u);
        if(columns==null) columns=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor c=new MatrixCursor(columns);
        MatrixCursor.RowBuilder row=c.newRow();
        for(String key:columns) {
            if(OpenableColumns.DISPLAY_NAME.equals(key)) row.add("DeckMonitor.apk");
            else if(OpenableColumns.SIZE.equals(key)) row.add(file(getContext()).length());
            else row.add(null);
        }
        return c;
    }
    @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
}
