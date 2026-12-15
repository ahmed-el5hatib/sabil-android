package app.sabil.mobile;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Asks GitHub Releases what the newest Android build is.
 *
 * The feed is the public releases of the repository, the same place the
 * desktop app reads. No token, no account: the check is one GET, and it is the
 * only thing this app ever uses the network for.
 */
final class UpdateChecker {

  /** The repository the releases live in. Public, so no credential is needed. */
  private static final String FEED = "https://api.github.com/repos/ahmed-el5hatib/sabil-android/releases?per_page=20";

  /** Android releases are tagged `mobile-v0.2.0`; the desktop ones are `v0.2.0`. */
  private static final String TAG_PREFIX = "mobile-v";

  private UpdateChecker() {}

  static final class Release {
    String tag;
    String versionName;
    String notes;
    String apkUrl;
    int versionCode;
  }

  /** major*10000 + minor*100 + patch, so 0.2.1 > 0.2.0 without parsing strings. */
  static int codeOf(String versionName) {
    String[] parts = versionName.split("\\.");
    int major = parts.length > 0 ? intOf(parts[0]) : 0;
    int minor = parts.length > 1 ? intOf(parts[1]) : 0;
    int patch = parts.length > 2 ? intOf(parts[2].replaceAll("[^0-9].*$", "")) : 0;
    return major * 10000 + minor * 100 + patch;
  }

  private static int intOf(String value) {
    try {
      return Integer.parseInt(value.trim());
    } catch (Exception ignored) {
      return 0;
    }
  }

  /**
   * The newest Android release newer than {@code currentCode}, or null when the
   * installed build is already the newest one.
   */
  static Release newest(String json, int currentCode) throws Exception {
    JSONArray releases = new JSONArray(json);
    Release best = null;
    for (int i = 0; i < releases.length(); i++) {
      JSONObject release = releases.getJSONObject(i);
      // Mobile builds are published as prereleases so they never compete for
      // "latest" in the API, which the desktop updater reads. The `mobile-v`
      // tag is what makes a release a phone release, so prerelease is not a
      // reason to skip it here.
      if (release.optBoolean("draft")) continue;
      String tag = release.optString("tag_name", "");
      if (!tag.startsWith(TAG_PREFIX)) continue;

      String versionName = tag.substring(TAG_PREFIX.length());
      int code = codeOf(versionName);
      if (code <= currentCode) continue;
      if (best != null && code <= best.versionCode) continue;

      JSONArray assets = release.optJSONArray("assets");
      if (assets == null) continue;
      String url = null;
      for (int a = 0; a < assets.length(); a++) {
        JSONObject asset = assets.getJSONObject(a);
        String name = asset.optString("name", "");
        if (name.endsWith(".apk")) {
          url = asset.optString("browser_download_url", null);
          break;
        }
      }
      if (url == null) continue;

      Release found = new Release();
      found.tag = tag;
      found.versionName = versionName;
      found.versionCode = code;
      found.notes = release.optString("body", "").trim();
      found.apkUrl = url;
      best = found;
    }
    return best;
  }

  /** One GET against the public feed. */
  static String fetchFeed() throws Exception {
    HttpURLConnection connection = (HttpURLConnection) new URL(FEED).openConnection();
    connection.setConnectTimeout(8000);
    connection.setReadTimeout(8000);
    connection.setRequestProperty("Accept", "application/vnd.github+json");
    connection.setRequestProperty("User-Agent", "Sabil-Android");
    try {
      int status = connection.getResponseCode();
      if (status != 200) throw new IllegalStateException("HTTP " + status);
      InputStream in = connection.getInputStream();
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buffer = new byte[8192];
      int read;
      while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
      in.close();
      return out.toString("UTF-8");
    } finally {
      connection.disconnect();
    }
  }
}
