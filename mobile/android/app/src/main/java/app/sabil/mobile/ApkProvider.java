package app.sabil.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Hands the downloaded update to Android's installer.
 *
 * Android will not accept a `file://` path from one app to another, so the APK
 * in the app's own cache is served over a `content://` URI with a one-shot read
 * grant. That is the whole of it: one file, read only, nothing else exposed.
 */
public class ApkProvider extends ContentProvider {

  static final String AUTHORITY = "app.sabil.mobile.updates";
  static final String FILE_NAME = "sabil-update.apk";

  static File fileFor(Context context) {
    return new File(context.getCacheDir(), FILE_NAME);
  }

  static Uri uriFor(Context context) {
    return Uri.parse("content://" + AUTHORITY + "/" + FILE_NAME);
  }

  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    Context context = getContext();
    if (context == null) throw new FileNotFoundException("no context");
    File file = fileFor(context);
    if (!file.exists()) throw new FileNotFoundException(file.getAbsolutePath());
    return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
  }

  @Override
  public String getType(Uri uri) {
    return "application/vnd.android.package-archive";
  }

  @Override
  public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
    File file = fileFor(getContext());
    String[] columns = projection != null ? projection
        : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
    MatrixCursor cursor = new MatrixCursor(columns, 1);
    Object[] row = new Object[columns.length];
    for (int i = 0; i < columns.length; i++) {
      if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) row[i] = file.getName();
      else if (OpenableColumns.SIZE.equals(columns[i])) row[i] = file.length();
      else row[i] = null;
    }
    cursor.addRow(row);
    return cursor;
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    throw new UnsupportedOperationException("read only");
  }

  @Override
  public int delete(Uri uri, String selection, String[] args) {
    throw new UnsupportedOperationException("read only");
  }

  @Override
  public int update(Uri uri, ContentValues values, String selection, String[] args) {
    throw new UnsupportedOperationException("read only");
  }
}
