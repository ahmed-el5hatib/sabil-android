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
 * Hands two strictly whitelisted app-cache files to Android intents over `content://`:
 *  1. `sabil-update.apk` -> Android package installer
 *  2. `sabil-card.png`   -> Android system Share Sheet (WhatsApp, Telegram, Gallery, etc.)
 *
 * Read-only, zero path traversal, nothing else exposed.
 */
public class ApkProvider extends ContentProvider {

  static final String AUTHORITY = "app.sabil.mobile.updates";
  static final String FILE_NAME = "sabil-update.apk";
  static final String CARD_NAME = "sabil-card.png";

  static File fileFor(Context context) {
    return new File(context.getCacheDir(), FILE_NAME);
  }

  static Uri uriFor(Context context) {
    return Uri.parse("content://" + AUTHORITY + "/" + FILE_NAME);
  }

  static File cardFileFor(Context context) {
    return new File(context.getCacheDir(), CARD_NAME);
  }

  static Uri cardUriFor(Context context) {
    return Uri.parse("content://" + AUTHORITY + "/" + CARD_NAME);
  }

  private static boolean isCard(Uri uri) {
    if (uri == null) return false;
    String last = uri.getLastPathSegment();
    return CARD_NAME.equals(last);
  }

  private File resolveFile(Uri uri) {
    Context context = getContext();
    if (context == null) return null;
    return isCard(uri) ? cardFileFor(context) : fileFor(context);
  }

  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    File file = resolveFile(uri);
    if (file == null) throw new FileNotFoundException("no context");
    if (!file.exists()) throw new FileNotFoundException(file.getAbsolutePath());
    return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
  }

  @Override
  public String getType(Uri uri) {
    return isCard(uri) ? "image/png" : "application/vnd.android.package-archive";
  }

  @Override
  public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
    File file = resolveFile(uri);
    String[] columns = projection != null ? projection
        : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
    MatrixCursor cursor = new MatrixCursor(columns, 1);
    Object[] row = new Object[columns.length];
    for (int i = 0; i < columns.length; i++) {
      if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) row[i] = file != null ? file.getName() : "";
      else if (OpenableColumns.SIZE.equals(columns[i])) row[i] = file != null ? file.length() : 0L;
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
