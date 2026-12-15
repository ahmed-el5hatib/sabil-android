package app.sabil.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.InputStream;

/**
 * The phone shell.
 *
 * The app itself is the bundle in assets/www. This class serves that bundle
 * from a virtual https origin inside the WebView, so the page gets a real
 * secure origin for media without a socket, a port or a server to keep alive.
 */
public class MainActivity extends Activity {

  private static final String TAG = "Sabil";

  /**
   * The bundle is served from this virtual origin. Nothing listens on a port:
   * shouldInterceptRequest answers every request for it out of the APK, which is
   * what the androidx asset loader does, without the dependency.
   */
  private static final String ASSET_HOST = "appassets.androidplatform.net";
  private static final String ASSET_ROOT = "www";
  /** The bundle's own files sit under /assets/ in the APK, so the URL keeps
   *  the same shape: /index.html and /assets/… map straight onto assets/www. */
  private static final String APP_URL = "https://" + ASSET_HOST + "/index.html";

  private WebView web;
  private Updater updater;
  private volatile boolean drawerOpen = false;

  private final StringBuilder log = new StringBuilder();
  private boolean usingServer = false;
  private int pageAttempts = 0;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);

    note("سبيل " + versionName() + " (" + versionCode() + ")");
    note("android " + android.os.Build.VERSION.RELEASE + " · api " + android.os.Build.VERSION.SDK_INT);

    web = new WebView(this);
    web.setLayoutParams(new ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    web.setBackgroundColor(Color.parseColor("#F4EDE1"));

    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(true);
    settings.setAllowContentAccess(false);
    settings.setSupportZoom(false);
    settings.setBuiltInZoomControls(false);
    settings.setTextZoom(100);
    // Recitations start from a tap, and the page must be allowed to start them.
    settings.setMediaPlaybackRequiresUserGesture(false);

    // YouTube's embed inside a WebView treats a bare cookie jar as a stranger and
    // answers with "sign in to confirm you're not a bot". A normal phone browser
    // user agent and a shared cookie jar are what make the embed behave.
    android.webkit.CookieManager cookies = android.webkit.CookieManager.getInstance();
    cookies.setAcceptCookie(true);
    cookies.setAcceptThirdPartyCookies(web, true);
    settings.setUserAgentString(
        "Mozilla/5.0 (Linux; Android 14; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) "
            + "Chrome/124.0.0.0 Mobile Safari/537.36");

    web.addJavascriptInterface(new Bridge(), "SabilNative");
    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        if (uri.getHost() != null && uri.getHost().equals(ASSET_HOST)) return false;
        if (scheme.equals("file") || scheme.equals("about") || scheme.equals("data")) return false;
        openOutside(uri);
        return true;
      }

      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request == null ? null : request.getUrl();
        if (uri == null || uri.getHost() == null || !ASSET_HOST.equals(uri.getHost())) return null;
        String path = uri.getPath() == null ? "/" : uri.getPath();
        String assetPath = ASSET_ROOT + path;
        try {
          return new WebResourceResponse(mimeFor(assetPath), "utf-8", getAssets().open(assetPath));
        } catch (Exception missing) {
          note("asset missing: " + path);
          // A route without a file name is the app itself, not a missing file.
          if (path.indexOf('.') < 0) {
            try {
              return new WebResourceResponse("text/html", "utf-8",
                  getAssets().open(ASSET_ROOT + "/index.html"));
            } catch (Exception failed) {
              return null;
            }
          }
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
              new java.util.HashMap<String, String>(), null);
        }
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request == null || !request.isForMainFrame()) return;
        note("page error: " + error.getDescription() + " (" + error.getErrorCode() + ")");
        if (usingServer && pageAttempts == 0) {
          pageAttempts++;
          note("falling back to the bundled copy");
          loadBundled();
          return;
        }
        showFailure("مش عارف يفتح الشاشة", "الشاشة ما اتحمّلتش من جوه التطبيق.");
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        // A page that loaded but rendered nothing is still a blank screen.
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
          @Override
          public void run() {
            view.evaluateJavascript(
                "(function(){var r=document.getElementById('root');return r?String(r.childElementCount):'-1'})()",
                new android.webkit.ValueCallback<String>() {
                  @Override
                  public void onReceiveValue(String value) {
                    String count = value == null ? "-1" : value.replace("\"", "");
                    if ("0".equals(count) || "-1".equals(count)) {
                      note("the app rendered nothing (root children: " + count + ")");
                      if (usingServer && pageAttempts == 0) {
                        pageAttempts++;
                        note("falling back to the bundled copy");
                        loadBundled();
                        return;
                      }
                      showFailure("الشاشة فتحت فاضية", "الكود اتحمّل لكن مفيش حاجة ظهرت.");
                    } else {
                      note("app rendered (" + count + " nodes)");
                    }
                  }
                });
          }
        }, 2500);
      }
    });

    setContentView(web);

    updater = new Updater(this);

    if (saved != null) {
      web.restoreState(saved);
    } else {
      // A launch query from outside, used by the device check to open one screen
      // directly instead of guessing where to tap. Nothing in the app sets it.
      String query = getIntent() == null ? null : getIntent().getStringExtra("sabilQuery");
      loadApp(query);
    }
    updater.checkQuietly();
  }

  /**
   * The bundle comes from the virtual origin. If even that fails, the same files
   * are loaded from the APK directly, which works but cannot play media; the
   * About screen says so when that happens.
   */
  private void loadApp() {
    loadApp(null);
  }

  private void loadApp(String query) {
    usingServer = true;
    String url = query == null || query.isEmpty() ? APP_URL : APP_URL + "?" + query;
    note("loading " + url);
    web.loadUrl(url);
  }

  private void loadBundled() {
    usingServer = false;
    note("loading file:///android_asset/www/index.html");
    web.loadUrl("file:///android_asset/www/index.html");
  }

  /** The type each asset needs; a wrong one stops the page from running. */
  private static String mimeFor(String path) {
    String lower = path.toLowerCase();
    if (lower.endsWith(".html")) return "text/html";
    if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
    if (lower.endsWith(".css")) return "text/css";
    if (lower.endsWith(".json")) return "application/json";
    if (lower.endsWith(".svg")) return "image/svg+xml";
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".woff2")) return "font/woff2";
    if (lower.endsWith(".woff")) return "font/woff";
    if (lower.endsWith(".ttf")) return "font/ttf";
    if (lower.endsWith(".otf")) return "font/otf";
    if (lower.endsWith(".mp3")) return "audio/mpeg";
    return "application/octet-stream";
  }

  /** Never a white screen: the failure, the stage, and the log, in Arabic. */
  private void showFailure(final String title, final String detail) {
    runOnUiThread(new Runnable() {
      @Override
      public void run() {
        TextView text = new TextView(MainActivity.this);
        text.setText(title + "\n\n" + detail
            + "\n\nابعت السطور دي لصاحب التطبيق:\n\n" + log);
        text.setTextSize(15);
        text.setTextColor(Color.parseColor("#16203A"));
        text.setBackgroundColor(Color.parseColor("#F4EDE1"));
        text.setGravity(Gravity.TOP | Gravity.START);
        text.setPadding(48, 96, 48, 96);
        ScrollView scroll = new ScrollView(MainActivity.this);
        scroll.setBackgroundColor(Color.parseColor("#F4EDE1"));
        scroll.addView(text);
        setContentView(scroll);
      }
    });
  }

  private void note(String line) {
    Log.i(TAG, line);
    if (log.length() < 4000) log.append(line).append('\n');
  }

  private String versionName() {
    try {
      return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
    } catch (Exception ignored) {
      return "?";
    }
  }

  private int versionCode() {
    try {
      PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
      return info.versionCode;
    } catch (Exception ignored) {
      return -1;
    }
  }

  /** Back closes the drawer before it closes the app. */
  @Override
  public void onBackPressed() {
    if (drawerOpen) {
      drawerOpen = false;
      web.evaluateJavascript("window.__sabilCloseDrawer && window.__sabilCloseDrawer()", null);
      return;
    }
    super.onBackPressed();
  }

  @Override
  protected void onDestroy() {
    super.onDestroy();
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    web.saveState(out);
  }

  /** A link the app cannot render itself goes to whatever app owns it. */
  private void openOutside(Uri uri) {
    try {
      Intent out = new Intent(Intent.ACTION_VIEW, uri);
      out.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      startActivity(out);
    } catch (Exception ignored) {
      // No browser and no app that can take the link: staying put is right.
    }
  }

  /** What the page keeps, and what it can ask the shell. */
  public class Bridge {
    private final SharedPreferences prefs;

    Bridge() {
      prefs = getSharedPreferences("sabil", MODE_PRIVATE);
    }

    @JavascriptInterface
    public String get(String key) {
      return prefs.getString(key, null);
    }

    @JavascriptInterface
    public void set(String key, String value) {
      prefs.edit().putString(key, value).apply();
    }

    @JavascriptInterface
    public void setDrawerOpen(boolean open) {
      drawerOpen = open;
    }

    /** What the About screen shows him, and what he can copy into a message. */
    @JavascriptInterface
    public String diagnostics() {
      return "origin: " + (usingServer ? "loopback http (media can play)" : "file (media cannot play)")
          + "\n" + log;
    }

    /** False when the app fell back to file://, where audio will not start. */
    @JavascriptInterface
    public boolean playbackFromServer() {
      return usingServer;
    }

    /**
     * The version Android has installed, which is the one the updater compares.
     * The page must show this and not a constant baked into the bundle, so what
     * he reads and what the update check uses can never disagree.
     */
    @JavascriptInterface
    public String appVersion() {
      return versionName();
    }

    /* ---- files kept on the phone ---- */

    @JavascriptInterface
    public void downloadStart(String url, String name) {
      Downloads.start(MainActivity.this, url, name);
    }

    @JavascriptInterface
    public String downloadList() {
      return Downloads.list(MainActivity.this);
    }

    @JavascriptInterface
    public boolean downloadHas(String name) {
      return Downloads.isDownloaded(MainActivity.this, name);
    }

    @JavascriptInterface
    public String downloadPath(String name) {
      return Downloads.path(MainActivity.this, name);
    }

    @JavascriptInterface
    public void downloadRemove(String name) {
      Downloads.remove(MainActivity.this, name);
    }

    /**
     * A small HTTPS GET for the page, answered natively.
     *
     * The page's own fetch() is subject to CORS, and the thumbnail endpoint does
     * not send the headers that would allow it from our origin. Doing it here
     * keeps the page honest: one call, a body or an empty string.
     */
    @JavascriptInterface
    public String httpGet(String url) {
      java.net.HttpURLConnection connection = null;
      try {
        java.net.URL target = new java.net.URL(url);
        if (!"https".equals(target.getProtocol())) return "";
        connection = (java.net.HttpURLConnection) target.openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(8000);
        connection.setRequestProperty("User-Agent", "Sabil/" + versionName());
        int code = connection.getResponseCode();
        if (code < 200 || code >= 300) {
          note("http " + code + " for " + target.getHost());
          return "";
        }
        java.io.InputStream stream = connection.getInputStream();
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = stream.read(buffer)) > 0) out.write(buffer, 0, read);
        stream.close();
        return out.toString("UTF-8");
      } catch (Exception failed) {
        note("http failed: " + failed);
        return "";
      } finally {
        if (connection != null) connection.disconnect();
      }
    }

    /* ---- playback: the page sends commands, the service owns the truth ---- */

    @JavascriptInterface
    public void playQueue(String queueJson, int index) {
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(PlaybackService.ACTION_PLAY);
      intent.putExtra("queue", queueJson);
      intent.putExtra("index", index);
      startService(intent);
    }

    @JavascriptInterface
    public void playerToggle() {
      command(PlaybackService.ACTION_TOGGLE);
    }

    @JavascriptInterface
    public void playerNext() {
      command(PlaybackService.ACTION_NEXT);
    }

    @JavascriptInterface
    public void playerPrevious() {
      command(PlaybackService.ACTION_PREVIOUS);
    }

    @JavascriptInterface
    public void playerSeek(long positionMs) {
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(PlaybackService.ACTION_SEEK);
      intent.putExtra("position", positionMs);
      startService(intent);
    }

    @JavascriptInterface
    public void playerSpeed(float speed) {
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(PlaybackService.ACTION_SPEED);
      intent.putExtra("speed", speed);
      startService(intent);
    }

    @JavascriptInterface
    public void playerStop() {
      command(PlaybackService.ACTION_STOP);
    }

    /** The player screen polls this: position, duration, playing, index. */
    @JavascriptInterface
    public String playerState() {
      return PlaybackService.Snapshot.toJson();
    }

    private void command(String action) {
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(action);
      startService(intent);
    }

    @JavascriptInterface
    public void checkUpdate() {
      updater.checkForWeb(new Updater.Callback() {
        @Override
        public void onResult(final String json) {
          runOnUiThread(new Runnable() {
            @Override
            public void run() {
              web.evaluateJavascript("window.__sabilUpdate && window.__sabilUpdate(" + JSONObject.quote(json) + ")", null);
            }
          });
        }
      });
    }

    @JavascriptInterface
    public void open(final String url) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          openOutside(Uri.parse(url));
        }
      });
    }
  }
}
