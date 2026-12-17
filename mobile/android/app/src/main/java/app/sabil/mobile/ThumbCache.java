package app.sabil.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;

/**
 * Disk-backed thumbnail cache under getCacheDir()/thumbs/.
 *
 * Each video or playlist thumbnail is fetched once over HTTPS, stored atomically
 * on disk, and served offline on every subsequent load through
 * https://appassets.androidplatform.net/thumbs/...
 */
final class ThumbCache {

  private ThumbCache() {}

  static File folder(Context context) {
    File dir = new File(context.getCacheDir(), "thumbs");
    if (!dir.exists()) dir.mkdirs();
    return dir;
  }

  private static String cleanId(String id) {
    if (id == null) return "";
    return id.replaceAll("[^A-Za-z0-9_-]", "");
  }

  @SuppressWarnings("deprecation")
  private static boolean isOnline(Context context) {
    try {
      ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
      if (cm == null) return true;
      NetworkInfo info = cm.getActiveNetworkInfo();
      return info != null && info.isConnected();
    } catch (Exception ignored) {
      return true;
    }
  }

  static File getVideoThumb(Context context, String rawVideoId) {
    String id = cleanId(rawVideoId);
    if (id.length() < 6) return null;
    File target = new File(folder(context), "v_" + id + ".jpg");
    if (target.exists() && target.length() > 512) return target;
    if (!isOnline(context)) return null;
    if (download("https://i.ytimg.com/vi/" + id + "/hqdefault.jpg", target)) return target;
    if (download("https://i.ytimg.com/vi/" + id + "/mqdefault.jpg", target)) return target;
    return null;
  }

  static File getSeriesThumb(Context context, String rawPlaylistId) {
    String id = cleanId(rawPlaylistId);
    if (id.length() < 10) return null;
    File target = new File(folder(context), "p_" + id + ".jpg");
    if (target.exists() && target.length() > 512) return target;
    if (!isOnline(context)) return null;
    try {
      String endpoint = "https://www.youtube.com/oembed?format=json&url="
          + URLEncoder.encode("https://www.youtube.com/playlist?list=" + id, "UTF-8");
      String body = getText(endpoint);
      if (body == null || body.isEmpty()) return null;
      JSONObject json = new JSONObject(body);
      String thumbUrl = json.optString("thumbnail_url", "");
      if (thumbUrl.startsWith("https://") && download(thumbUrl, target)) {
        return target;
      }
    } catch (Exception ignored) {
      // Offline or unreachable: UI renders the designed Arabic monogram fallback tile.
    }
    return null;
  }

  static long totalBytes(Context context) {
    long sum = 0;
    File[] files = folder(context).listFiles();
    if (files != null) {
      for (File f : files) {
        if (f.isFile()) sum += f.length();
      }
    }
    return sum;
  }

  static void clear(Context context) {
    File[] files = folder(context).listFiles();
    if (files != null) {
      for (File f : files) {
        if (f.isFile()) f.delete();
      }
    }
  }

  private static String getText(String rawUrl) {
    HttpURLConnection conn = null;
    try {
      URL url = new URL(rawUrl);
      if (!"https".equals(url.getProtocol())) return null;
      conn = (HttpURLConnection) url.openConnection();
      conn.setConnectTimeout(6000);
      conn.setReadTimeout(6000);
      conn.setRequestProperty("User-Agent", "Sabil-Android");
      if (conn.getResponseCode() != 200) return null;
      InputStream in = conn.getInputStream();
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buf = new byte[4096];
      int n;
      while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
      in.close();
      return out.toString("UTF-8");
    } catch (Exception ignored) {
      return null;
    } finally {
      if (conn != null) conn.disconnect();
    }
  }

  private static boolean download(String rawUrl, File target) {
    HttpURLConnection conn = null;
    File part = new File(target.getAbsolutePath() + ".part");
    try {
      URL url = new URL(rawUrl);
      if (!"https".equals(url.getProtocol())) return false;
      conn = (HttpURLConnection) url.openConnection();
      conn.setConnectTimeout(6000);
      conn.setReadTimeout(8000);
      conn.setRequestProperty("User-Agent", "Sabil-Android");
      if (conn.getResponseCode() != 200) return false;
      InputStream in = conn.getInputStream();
      FileOutputStream out = new FileOutputStream(part);
      byte[] buf = new byte[8192];
      int n;
      long total = 0;
      while ((n = in.read(buf)) > 0) {
        out.write(buf, 0, n);
        total += n;
      }
      out.flush();
      out.close();
      in.close();
      if (total > 512 && part.renameTo(target)) return true;
      part.delete();
      return false;
    } catch (Exception ignored) {
      if (part.exists()) part.delete();
      return false;
    } finally {
      if (conn != null) conn.disconnect();
    }
  }
}
