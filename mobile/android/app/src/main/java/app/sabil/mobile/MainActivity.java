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
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

/**
 * The phone shell.
 *
 * The app itself is the bundle in assets/www. This class gives it a place to
 * keep what it remembers, a loopback origin so media can start, the updater,
 * and — the part that matters most when something goes wrong — a screen that
 * says what failed instead of a white page.
 */
public class MainActivity extends Activity {

  private static final String TAG = "Sabil";

  private WebView web;
  private Updater updater;
  private AssetServer server;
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

    web.addJavascriptInterface(new Bridge(), "SabilNative");
    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        if (scheme.equals("http") && uri.getHost() != null && uri.getHost().equals("127.0.0.1")) return false;
        if (scheme.equals("file") || scheme.equals("about") || scheme.equals("data")) return false;
        openOutside(uri);
        return true;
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
      loadApp();
    }
    updater.checkQuietly();
  }

  /** The loopback origin first; the bundled copy if it cannot be reached. */
  private void loadApp() {
    try {
      if (server == null) server = new AssetServer(this);
      int port = server.start();
      note("asset server: " + (port > 0 ? "port " + port : "did not start"));
      if (port > 0 && server.ready(2000)) {
        usingServer = true;
        note("loading http://127.0.0.1:" + port + "/index.html");
        web.loadUrl("http://127.0.0.1:" + port + "/index.html");
        return;
      }
      note("asset server did not answer; using the bundled copy");
    } catch (Exception failed) {
      note("asset server failed: " + failed);
    }
    loadBundled();
  }

  private void loadBundled() {
    usingServer = false;
    note("loading file:///android_asset/www/index.html");
    web.loadUrl("file:///android_asset/www/index.html");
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
    if (server != null) server.stop();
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
