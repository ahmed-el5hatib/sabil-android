package app.sabil.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The files he keeps on the phone.
 *
 * Only what the source publishes for offline use: the recitation CDN serves plain
 * mp3 files and says nothing against keeping them. Nothing here touches YouTube —
 * its terms do not allow downloading, so a lesson is streamed and never stored.
 */
public class Downloads {

  private static final ExecutorService WORKER = Executors.newFixedThreadPool(2);
  private static final Map<String, long[]> PROGRESS = new HashMap<>();

  static File folder(Context context) {
    File dir = new File(context.getExternalFilesDir(null), "downloads");
    if (!dir.exists()) dir.mkdirs();
    return dir;
  }

  /** A name that cannot escape the folder or collide by accident. */
  static String safeName(String name) {
    String cleaned = name.replaceAll("[^\\p{L}\\p{N}._-]", "_");
    if (cleaned.length() > 90) cleaned = cleaned.substring(cleaned.length() - 90);
    return cleaned.isEmpty() ? "file.mp3" : cleaned;
  }

  static boolean isDownloaded(Context context, String name) {
    File file = new File(folder(context), safeName(name));
    return file.exists() && file.length() > 1024;
  }

  static String path(Context context, String name) {
    return new File(folder(context), safeName(name)).getAbsolutePath();
  }

  static void start(final Context context, final String url, final String name) {
    final String file = safeName(name);
    if (isDownloaded(context, file)) return;
    PROGRESS.put(file, new long[] { 0, -1 });
    WORKER.execute(new Runnable() {
      @Override
      public void run() {
        HttpURLConnection connection = null;
        try {
          URL target = new URL(url);
          if (!"https".equals(target.getProtocol())) return;
          connection = (HttpURLConnection) target.openConnection();
          connection.setConnectTimeout(15000);
          connection.setReadTimeout(30000);
          connection.setRequestProperty("User-Agent", "Sabil");
          int code = connection.getResponseCode();
          if (code < 200 || code >= 300) {
            PROGRESS.remove(file);
            return;
          }
          long total = connection.getContentLengthLong();
          File part = new File(folder(context), file + ".part");
          InputStream input = connection.getInputStream();
          FileOutputStream output = new FileOutputStream(part);
          byte[] buffer = new byte[16384];
          long done = 0;
          int read;
          while ((read = input.read(buffer)) > 0) {
            output.write(buffer, 0, read);
            done += read;
            PROGRESS.put(file, new long[] { done, total });
          }
          output.close();
          input.close();
          File done_file = new File(folder(context), file);
          if (part.renameTo(done_file)) PROGRESS.remove(file);
        } catch (Exception failed) {
          PROGRESS.remove(file);
        } finally {
          if (connection != null) connection.disconnect();
        }
      }
    });
  }

  /** Every file on the phone, with its size, plus what is still coming. */
  static String list(Context context) {
    try {
      JSONArray items = new JSONArray();
      File[] files = folder(context).listFiles();
      if (files != null) {
        for (File file : files) {
          if (file.getName().endsWith(".part")) continue;
          JSONObject item = new JSONObject();
          item.put("name", file.getName());
          item.put("size", file.length());
          item.put("path", file.getAbsolutePath());
          items.put(item);
        }
      }
      JSONObject busy = new JSONObject();
      for (Map.Entry<String, long[]> entry : PROGRESS.entrySet()) {
        JSONObject item = new JSONObject();
        item.put("done", entry.getValue()[0]);
        item.put("total", entry.getValue()[1]);
        busy.put(entry.getKey(), item);
      }
      JSONObject result = new JSONObject();
      result.put("files", items);
      result.put("progress", busy);
      return result.toString();
    } catch (Exception failed) {
      return "{\"files\":[],\"progress\":{}}";
    }
  }

  static void remove(Context context, String name) {
    File file = new File(folder(context), safeName(name));
    if (file.exists()) file.delete();
    File part = new File(folder(context), safeName(name) + ".part");
    if (part.exists()) part.delete();
  }
}
