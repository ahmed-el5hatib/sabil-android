package app.sabil.mobile;

import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Isolated YouTube audio-only stream resolver for Android background playback.
 *
 * Kept strictly behind this single class so any YouTube protocol change fails
 * gracefully and returns `{ "ok": false }`, letting the UI fall back seamlessly
 * to the official in-app YouTube embed without disrupting the app.
 */
final class YouTubeAudioResolver {

  private static final String TAG = "SabilAudio";
  private static final long SESSION_TTL_MS = 20 * 60 * 1000L;
  private static final long STREAM_TTL_MS = 45 * 60 * 1000L;

  private static final String VR_UA =
      "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip";
  private static final String IOS_UA =
      "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)";
  private static final String EMBED_UA =
      "Mozilla/5.0 (Linux; Android 14; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

  private static final Pattern RE_VISITOR = Pattern.compile("\"VISITOR_DATA\":\"([^\"]+)\"");
  private static final Pattern RE_API_KEY = Pattern.compile("\"INNERTUBE_API_KEY\":\"([^\"]+)\"");

  private static volatile String cachedVisitor = "";
  private static volatile String cachedApiKey = "";
  private static volatile long sessionFetchedAt = 0L;

  private static final class CachedResult {
    final String json;
    final long at;
    CachedResult(String json, long at) {
      this.json = json;
      this.at = at;
    }
  }

  private static final Map<String, CachedResult> CACHE = new ConcurrentHashMap<>();

  private YouTubeAudioResolver() {}

  static void invalidate(String videoId) {
    if (videoId != null) CACHE.remove(videoId);
  }

  /** Resolve a direct M4A/MP4 audio-only stream URL for `videoId`. Never throws. */
  static String resolveJson(String videoId) {
    try {
      if (videoId == null || !videoId.matches("[A-Za-z0-9_-]{11}")) {
        return failJson("معرّف الفيديو غير صالح.");
      }

      long now = System.currentTimeMillis();
      CachedResult hit = CACHE.get(videoId);
      if (hit != null && now - hit.at < STREAM_TTL_MS) {
        return hit.json;
      }

      ensureSession(videoId);

      // Try ANDROID_VR first, then IOS fallback (both yield direct itag=140 audio/mp4).
      JSONObject resolved = tryClient(videoId, "ANDROID_VR", "28", "1.65.10", VR_UA);
      if (resolved == null) {
        resolved = tryClient(videoId, "IOS", "5", "20.10.4", IOS_UA);
      }
      if (resolved == null) {
        // Refresh session once in case visitorData expired.
        sessionFetchedAt = 0L;
        ensureSession(videoId);
        resolved = tryClient(videoId, "ANDROID_VR", "28", "1.65.10", VR_UA);
      }
      if (resolved != null) {
        String out = resolved.toString();
        CACHE.put(videoId, new CachedResult(out, now));
        return out;
      }
      return failJson("تعذر استخراج مسار الصوت المباشر — هيشتغل عبر التضمين.");
    } catch (Exception err) {
      Log.w(TAG, "resolve failed for " + videoId + ": " + err);
      return failJson("تعذر استخراج مسار الصوت المباشر — هيشتغل عبر التضمين.");
    }
  }

  private static void ensureSession(String videoId) {
    long now = System.currentTimeMillis();
    if (!cachedVisitor.isEmpty() && !cachedApiKey.isEmpty() && now - sessionFetchedAt < SESSION_TTL_MS) {
      return;
    }
    HttpURLConnection conn = null;
    try {
      URL url = new URL("https://www.youtube.com/embed/" + videoId);
      conn = (HttpURLConnection) url.openConnection();
      conn.setConnectTimeout(6000);
      conn.setReadTimeout(7000);
      conn.setRequestProperty("User-Agent", EMBED_UA);
      conn.setRequestProperty("Accept-Language", "ar,en;q=0.5");
      if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
        String html = readStream(conn.getInputStream(), 512 * 1024);
        Matcher mv = RE_VISITOR.matcher(html);
        if (mv.find()) cachedVisitor = mv.group(1);
        Matcher mk = RE_API_KEY.matcher(html);
        if (mk.find()) cachedApiKey = mk.group(1);
        sessionFetchedAt = now;
      }
    } catch (Exception ignored) {
      // proceed with whatever we have
    } finally {
      if (conn != null) conn.disconnect();
    }
  }

  private static JSONObject tryClient(String videoId, String clientName, String clientId, String clientVersion, String ua) {
    HttpURLConnection conn = null;
    try {
      JSONObject client = new JSONObject();
      client.put("clientName", clientName);
      client.put("clientVersion", clientVersion);
      client.put("hl", "ar");
      client.put("gl", "EG");
      if (!cachedVisitor.isEmpty()) client.put("visitorData", cachedVisitor);

      if ("ANDROID_VR".equals(clientName)) {
        client.put("deviceMake", "Oculus");
        client.put("deviceModel", "Quest 3");
        client.put("androidSdkVersion", 32);
        client.put("osName", "Android");
        client.put("osVersion", "12L");
      } else if ("IOS".equals(clientName)) {
        client.put("deviceMake", "Apple");
        client.put("deviceModel", "iPhone16,2");
        client.put("osName", "iPhone");
        client.put("osVersion", "18.3.2.22D82");
      }

      JSONObject context = new JSONObject();
      context.put("client", client);

      JSONObject payload = new JSONObject();
      payload.put("videoId", videoId);
      payload.put("context", context);
      payload.put("contentCheckOk", true);
      payload.put("racyCheckOk", true);

      String endpoint = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false"
          + (cachedApiKey.isEmpty() ? "" : "&key=" + cachedApiKey);
      conn = (HttpURLConnection) new URL(endpoint).openConnection();
      conn.setRequestMethod("POST");
      conn.setDoOutput(true);
      conn.setConnectTimeout(6500);
      conn.setReadTimeout(7500);
      conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
      conn.setRequestProperty("User-Agent", ua);
      conn.setRequestProperty("X-YouTube-Client-Name", clientId);
      conn.setRequestProperty("X-YouTube-Client-Version", clientVersion);
      conn.setRequestProperty("Origin", "https://www.youtube.com");
      if (!cachedVisitor.isEmpty()) conn.setRequestProperty("X-Goog-Visitor-Id", cachedVisitor);

      byte[] bytes = payload.toString().getBytes("UTF-8");
      OutputStream os = conn.getOutputStream();
      os.write(bytes);
      os.flush();
      os.close();

      int code = conn.getResponseCode();
      if (code < 200 || code >= 300) return null;

      String body = readStream(conn.getInputStream(), 2 * 1024 * 1024);
      JSONObject json = new JSONObject(body);
      JSONObject playability = json.optJSONObject("playabilityStatus");
      if (playability == null || !"OK".equals(playability.optString("status"))) return null;

      JSONObject streaming = json.optJSONObject("streamingData");
      if (streaming == null) return null;
      JSONArray adaptive = streaming.optJSONArray("adaptiveFormats");
      if (adaptive == null) return null;

      JSONObject best = null;
      int bestRank = -1;
      for (int i = 0; i < adaptive.length(); i++) {
        JSONObject f = adaptive.optJSONObject(i);
        if (f == null) continue;
        String directUrl = f.optString("url", "");
        if (directUrl.isEmpty()) continue;
        String mime = f.optString("mimeType", "").toLowerCase();
        if (!mime.startsWith("audio/")) continue;

        int itag = f.optInt("itag", 0);
        int rank;
        if (itag == 140) rank = 100; // AAC-LC 128kbps M4A — universal Android MediaPlayer support
        else if (mime.startsWith("audio/mp4")) rank = 80;
        else if (mime.contains("opus") || mime.startsWith("audio/webm")) rank = 50;
        else rank = 20;

        if (rank > bestRank) {
          bestRank = rank;
          best = f;
        }
      }

      if (best == null) return null;

      JSONObject result = new JSONObject();
      result.put("ok", true);
      result.put("url", best.optString("url"));
      result.put("ua", ua);
      result.put("mime", best.optString("mimeType", "audio/mp4"));
      result.put("itag", best.optInt("itag", 0));
      long durMs = best.optLong("approxDurationMs", 0L);
      if (durMs > 0) result.put("durationSeconds", durMs / 1000L);
      return result;
    } catch (Exception ignored) {
      return null;
    } finally {
      if (conn != null) conn.disconnect();
    }
  }

  private static String readStream(InputStream in, int maxBytes) throws Exception {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buf = new byte[8192];
    int n;
    int total = 0;
    while ((n = in.read(buf)) > 0) {
      out.write(buf, 0, n);
      total += n;
      if (total >= maxBytes) break;
    }
    in.close();
    return out.toString("UTF-8");
  }

  private static String failJson(String reason) {
    try {
      JSONObject obj = new JSONObject();
      obj.put("ok", false);
      obj.put("reason", reason);
      return obj.toString();
    } catch (Exception ignored) {
      return "{\"ok\":false}";
    }
  }
}
