package app.sabil.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Offline downloads with HTTP Range resume, real progress, and Arabic error reporting.
 *
 * Licensed direct-HTTP sources (mp3quran.net, archive.org, and direct media URLs on
 * sheikhs' own sites) are handled natively here. Any YouTube download layer is
 * strictly isolated behind isYouTubeUrl() so YouTube restrictions can never affect
 * licensed downloads.
 */
public class Downloads {

  private static final ExecutorService WORKER = Executors.newFixedThreadPool(2);
  private static final Object LOCK = new Object();
  private static final Map<String, JSONObject> INDEX = new LinkedHashMap<>();
  private static final Set<String> CANCELLED = Collections.newSetFromMap(new ConcurrentHashMap<String, Boolean>());
  private static volatile boolean loaded = false;

  static File folder(Context context) {
    File dir = new File(context.getExternalFilesDir(null), "downloads");
    if (!dir.exists()) dir.mkdirs();
    return dir;
  }

  private static File indexFile(Context context) {
    return new File(folder(context), "downloads-index.json");
  }

  static String safeName(String name) {
    if (name == null) return "file.mp3";
    String cleaned = name.replaceAll("[^\\p{L}\\p{N}._-]", "_");
    if (cleaned.length() > 96) cleaned = cleaned.substring(cleaned.length() - 96);
    return cleaned.isEmpty() ? "file.mp3" : cleaned;
  }

  /** Isolated YouTube guard: YouTube streams in-app and is never downloaded here. */
  private static boolean isYouTubeUrl(String rawUrl) {
    try {
      String host = new URL(rawUrl).getHost().toLowerCase();
      return host.contains("youtube.com") || host.equals("youtu.be") || host.contains("youtube-nocookie.com");
    } catch (Exception ignored) {
      return false;
    }
  }

  private static boolean isAllowedLicensedUrl(String rawUrl) {
    try {
      URL u = new URL(rawUrl);
      if (!"https".equals(u.getProtocol())) return false;
      if (isYouTubeUrl(rawUrl)) return false;
      String host = u.getHost().toLowerCase();
      if (host.endsWith("mp3quran.net") || host.endsWith("archive.org")) return true;
      // Allow direct audio files and verified podcast RSS CDN redirect endpoints
      // (Content-Type is also validated on HTTP response so HTML pages are rejected).
      String p = u.getPath().toLowerCase();
      if (p.endsWith(".mp3") || p.endsWith(".m4a") || p.endsWith(".ogg") || p.endsWith(".opus") || p.endsWith(".wav") || p.endsWith(".aac")) {
        return true;
      }
      return host.contains("anchor.fm")
          || host.contains("buzzsprout.com")
          || host.contains("podtrac.com")
          || host.contains("megaphone.fm")
          || host.contains("cloudfront.net")
          || host.contains("soundcloud.com")
          || host.contains("simplecast.com")
          || host.contains("transistor.fm")
          || host.contains("podbean.com")
          || host.contains("spreaker.com")
          || host.contains("libsyn.com")
          || host.contains("omnycontent.com")
          || host.contains("acast.com")
          || host.contains("chrt.fm")
          || host.contains("pdst.fm");
    } catch (Exception ignored) {
      return false;
    }
  }

  private static void ensureLoaded(Context context) {
    if (loaded) return;
    synchronized (LOCK) {
      if (loaded) return;
      loaded = true;
      File file = indexFile(context);
      if (file.exists()) {
        try {
          FileInputStream in = new FileInputStream(file);
          ByteArrayOutputStream out = new ByteArrayOutputStream();
          byte[] buf = new byte[4096];
          int n;
          while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
          in.close();
          JSONArray arr = new JSONArray(out.toString("UTF-8"));
          for (int i = 0; i < arr.length(); i++) {
            JSONObject job = arr.getJSONObject(i);
            String name = job.optString("name", "");
            if (name.isEmpty()) continue;
            String st = job.optString("status", "stopped");
            File finished = new File(folder(context), name);
            if ("done".equals(st) && (!finished.exists() || finished.length() <= 1024)) {
              job.put("status", "stopped");
            } else if ("running".equals(st) || "queued".equals(st)) {
              // Interrupted by app kill: keep .part file on disk so resume picks up via Range!
              File part = new File(folder(context), name + ".part");
              job.put("status", "stopped");
              job.put("speed", 0);
              job.put("done", part.exists() ? part.length() : job.optLong("done", 0));
            }
            INDEX.put(name, job);
          }
        } catch (Exception ignored) {
          // Corrupted index: rebuild from existing files on disk below.
        }
      }
      // Also pick up any files downloaded by earlier builds before downloads-index.json existed.
      File[] existing = folder(context).listFiles();
      if (existing != null) {
        for (File f : existing) {
          String fn = f.getName();
          if (!f.isFile() || fn.endsWith(".part") || fn.equals("downloads-index.json")) continue;
          if (!INDEX.containsKey(fn) && f.length() > 1024) {
            try {
              JSONObject job = new JSONObject();
              job.put("name", fn);
              job.put("title", fn.replaceFirst("\\.[^.]+$", ""));
              job.put("subtitle", "منزّل على الجهاز");
              job.put("url", "");
              job.put("path", f.getAbsolutePath());
              job.put("status", "done");
              job.put("done", f.length());
              job.put("total", f.length());
              job.put("speed", 0);
              job.put("error", "");
              job.put("createdAt", f.lastModified());
              INDEX.put(fn, job);
            } catch (Exception ignored) {}
          }
        }
      }
      saveIndex(context);
    }
  }

  private static void saveIndex(Context context) {
    try {
      JSONArray arr = new JSONArray();
      for (JSONObject job : INDEX.values()) arr.put(job);
      File target = indexFile(context);
      File tmp = new File(target.getAbsolutePath() + ".tmp");
      FileOutputStream out = new FileOutputStream(tmp);
      out.write(arr.toString().getBytes("UTF-8"));
      out.flush();
      out.close();
      tmp.renameTo(target);
    } catch (Exception ignored) {
      // Best-effort metadata persistence
    }
  }

  static boolean isDownloaded(Context context, String name) {
    File file = new File(folder(context), safeName(name));
    return file.exists() && file.length() > 1024;
  }

  static String path(Context context, String name) {
    return new File(folder(context), safeName(name)).getAbsolutePath();
  }

  static void start(final Context context, final String url, final String rawName) {
    startWithMeta(context, url, rawName, rawName == null ? "تلاوة" : rawName.replaceFirst("\\.[^.]+$", ""), "منزّل على الجهاز");
  }

  static void startWithMeta(final Context context, final String url, final String rawName,
                            final String title, final String subtitle) {
    ensureLoaded(context);
    final String file = safeName(rawName);
    CANCELLED.remove(file);

    synchronized (LOCK) {
      if (isDownloaded(context, file)) return;
      try {
        JSONObject job = INDEX.containsKey(file) ? INDEX.get(file) : new JSONObject();
        job.put("name", file);
        job.put("title", title != null && !title.isEmpty() ? title : file.replaceFirst("\\.[^.]+$", ""));
        job.put("subtitle", subtitle != null ? subtitle : "");
        job.put("url", url != null ? url : "");
        job.put("path", new File(folder(context), file).getAbsolutePath());
        job.put("createdAt", job.optLong("createdAt", System.currentTimeMillis()));
        if (isYouTubeUrl(url)) {
          job.put("status", "failed");
          job.put("error", "دروس يوتيوب بتتشتغل جوّه التطبيق بس ومش بتتنزّل من هنا.");
          INDEX.put(file, job);
          saveIndex(context);
          return;
        }
        if (!isAllowedLicensedUrl(url)) {
          job.put("status", "failed");
          job.put("error", "الرابط ده مش مصدر صوت مباشر متاح للتنزيل.");
          INDEX.put(file, job);
          saveIndex(context);
          return;
        }
        File part = new File(folder(context), file + ".part");
        job.put("status", "queued");
        job.put("done", part.exists() ? part.length() : 0);
        job.put("speed", 0);
        job.put("error", "");
        INDEX.put(file, job);
        saveIndex(context);
      } catch (Exception ignored) {
        return;
      }
    }

    WORKER.execute(new Runnable() {
      @Override
      public void run() {
        runJob(context.getApplicationContext(), url, file);
      }
    });
  }

  private static void runJob(Context context, String url, String file) {
    HttpURLConnection connection = null;
    try {
      File part = new File(folder(context), file + ".part");
      long existing = part.exists() ? part.length() : 0;

      String currentUrl = url;
      int code = -1;
      for (int hop = 0; hop < 6; hop++) {
        URL target = new URL(currentUrl);
        if (connection != null) connection.disconnect();
        connection = (HttpURLConnection) target.openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("User-Agent", "Sabil-Android");
        if (existing > 0) {
          connection.setRequestProperty("Range", "bytes=" + existing + "-");
        }
        code = connection.getResponseCode();
        if (code >= 300 && code < 400) {
          String loc = connection.getHeaderField("Location");
          if (loc != null && !loc.isEmpty()) {
            String nextUrl = new URL(target, loc).toString();
            if (!nextUrl.startsWith("https://")) {
              markFailed(context, file, "رابط التنزيل حوّل لرابط غير آمن.");
              return;
            }
            currentUrl = nextUrl;
            continue;
          }
        }
        break;
      }

      String contentType = connection.getContentType();
      if (contentType != null && contentType.toLowerCase().contains("text/html")) {
        markFailed(context, file, "الرابط ده مش ملف صوت مباشر متاح للتنزيل.");
        return;
      }
      boolean append = false;
      long total = -1;
      if (code == 206) {
        append = true;
        long contentLen = connection.getContentLengthLong();
        total = contentLen > 0 ? existing + contentLen : -1;
      } else if (code >= 200 && code < 300) {
        existing = 0;
        total = connection.getContentLengthLong();
      } else if (code == 416 && existing > 1024) {
        // Server says we already have all bytes; promote .part to final file.
        File finished = new File(folder(context), file);
        if (part.renameTo(finished)) {
          markDone(context, file, finished);
          return;
        }
        markFailed(context, file, "مقدرناش نحفظ الملف بعد اكتمال التنزيل.");
        return;
      } else {
        markFailed(context, file, "المصدر رجّع خطأ أثناء التنزيل (رمز " + code + "). جرّب تاني.");
        return;
      }

      updateRunning(context, file, existing, total, 0);

      InputStream input = connection.getInputStream();
      FileOutputStream output = new FileOutputStream(part, append);
      byte[] buffer = new byte[16384];
      long done = existing;
      long windowBytes = 0;
      long windowStart = System.currentTimeMillis();
      long lastSave = windowStart;
      int read;

      try {
        while ((read = input.read(buffer)) > 0) {
          if (CANCELLED.contains(file)) {
            output.flush();
            output.close();
            input.close();
            markStopped(context, file, done, total);
            return;
          }
          output.write(buffer, 0, read);
          done += read;
          windowBytes += read;
          long now = System.currentTimeMillis();
          if (now - windowStart >= 500) {
            long speed = (windowBytes * 1000L) / Math.max(1L, now - windowStart);
            updateRunning(context, file, done, total, speed);
            windowStart = now;
            windowBytes = 0;
            if (now - lastSave >= 2500) {
              synchronized (LOCK) { saveIndex(context); }
              lastSave = now;
            }
          }
        }
        output.flush();
      } finally {
        try { output.close(); } catch (Exception ignored) {}
        try { input.close(); } catch (Exception ignored) {}
      }

      if (total > 0 && done < total) {
        markStopped(context, file, done, total);
        return;
      }

      File finished = new File(folder(context), file);
      if (finished.exists()) finished.delete();
      if (part.renameTo(finished)) {
        markDone(context, file, finished);
      } else {
        markFailed(context, file, "التنزيل خلص بس مقدرناش نحفظ الملف على الجهاز.");
      }
    } catch (Exception failed) {
      File part = new File(folder(context), file + ".part");
      long kept = part.exists() ? part.length() : 0;
      String msg = failed instanceof java.net.UnknownHostException
          ? "مفيش اتصال بالإنترنت. لما يرجع النت دوس «كمّل»."
          : "التنزيل اتقطع في النص. دوس «كمّل» عشان يكمل من مكان ما وقف.";
      markFailedWithBytes(context, file, kept, msg);
    } finally {
      if (connection != null) connection.disconnect();
    }
  }

  private static void updateRunning(Context context, String file, long done, long total, long speed) {
    synchronized (LOCK) {
      JSONObject job = INDEX.get(file);
      if (job == null) return;
      try {
        job.put("status", "running");
        job.put("done", done);
        if (total > 0) job.put("total", total);
        job.put("speed", speed);
        job.put("error", "");
      } catch (Exception ignored) {}
    }
  }

  private static void markDone(Context context, String file, File finished) {
    synchronized (LOCK) {
      JSONObject job = INDEX.get(file);
      if (job == null) return;
      try {
        job.put("status", "done");
        job.put("done", finished.length());
        job.put("total", finished.length());
        job.put("speed", 0);
        job.put("path", finished.getAbsolutePath());
        job.put("error", "");
        saveIndex(context);
      } catch (Exception ignored) {}
    }
  }

  private static void markStopped(Context context, String file, long done, long total) {
    synchronized (LOCK) {
      JSONObject job = INDEX.get(file);
      if (job == null) return;
      try {
        job.put("status", "stopped");
        job.put("done", done);
        if (total > 0) job.put("total", total);
        job.put("speed", 0);
        job.put("error", "");
        saveIndex(context);
      } catch (Exception ignored) {}
    }
  }

  private static void markFailed(Context context, String file, String error) {
    File part = new File(folder(context), file + ".part");
    markFailedWithBytes(context, file, part.exists() ? part.length() : 0, error);
  }

  private static void markFailedWithBytes(Context context, String file, long done, String error) {
    synchronized (LOCK) {
      JSONObject job = INDEX.get(file);
      if (job == null) return;
      try {
        job.put("status", "failed");
        job.put("done", done);
        job.put("speed", 0);
        job.put("error", error);
        saveIndex(context);
      } catch (Exception ignored) {}
    }
  }

  static void cancel(Context context, String name) {
    ensureLoaded(context);
    CANCELLED.add(safeName(name));
  }

  static void retry(Context context, String name) {
    ensureLoaded(context);
    String key = safeName(name);
    String url;
    String title;
    String subtitle;
    synchronized (LOCK) {
      JSONObject job = INDEX.get(key);
      if (job == null) return;
      url = job.optString("url", "");
      title = job.optString("title", key);
      subtitle = job.optString("subtitle", "");
    }
    if (!url.isEmpty()) {
      startWithMeta(context, url, key, title, subtitle);
    }
  }

  static String list(Context context) {
    ensureLoaded(context);
    synchronized (LOCK) {
      try {
        JSONArray jobs = new JSONArray();
        JSONArray files = new JSONArray();
        JSONObject busy = new JSONObject();
        for (JSONObject job : INDEX.values()) {
          jobs.put(job);
          String st = job.optString("status", "");
          String name = job.optString("name", "");
          if ("done".equals(st)) {
            JSONObject item = new JSONObject();
            item.put("name", name);
            item.put("title", job.optString("title", name));
            item.put("subtitle", job.optString("subtitle", ""));
            item.put("size", job.optLong("done", 0));
            item.put("path", job.optString("path", ""));
            files.put(item);
          } else if ("running".equals(st) || "queued".equals(st)) {
            JSONObject item = new JSONObject();
            item.put("done", job.optLong("done", 0));
            item.put("total", job.optLong("total", -1));
            item.put("speed", job.optLong("speed", 0));
            busy.put(name, item);
          }
        }
        JSONObject result = new JSONObject();
        result.put("jobs", jobs);
        result.put("files", files);
        result.put("progress", busy);
        return result.toString();
      } catch (Exception failed) {
        return "{\"jobs\":[],\"files\":[],\"progress\":{}}";
      }
    }
  }

  static long totalBytes(Context context) {
    long sum = 0;
    File[] files = folder(context).listFiles();
    if (files != null) {
      for (File f : files) {
        if (f.isFile() && !f.getName().equals("downloads-index.json")) sum += f.length();
      }
    }
    return sum;
  }

  static void remove(Context context, String name) {
    ensureLoaded(context);
    String key = safeName(name);
    CANCELLED.add(key);
    synchronized (LOCK) {
      INDEX.remove(key);
      File file = new File(folder(context), key);
      if (file.exists()) file.delete();
      File part = new File(folder(context), key + ".part");
      if (part.exists()) part.delete();
      saveIndex(context);
    }
  }
}
