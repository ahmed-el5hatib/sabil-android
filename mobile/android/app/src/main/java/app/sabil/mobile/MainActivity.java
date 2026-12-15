package app.sabil.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/**
 * The phone shell.
 *
 * The app itself is the same build the desktop window renders: the HTML, CSS
 * and JS in assets/www, so this class only does what a browser page cannot:
 * it gives the page a place to keep what it remembers (SharedPreferences), and
 * it sends a link out to the phone's browser or the YouTube app.
 */
public class MainActivity extends Activity {

  private WebView web;
  private Updater updater;
  private AssetServer server;
  private volatile boolean drawerOpen = false;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);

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

    web.addJavascriptInterface(new Bridge(this), "SabilNative");

    // The desktop app checks for updates on its own; so does this one.
    updater = new Updater(this);
    updater.checkQuietly();

    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        // The app's own pages stay inside; anything else leaves for the browser.
        if (scheme.equals("file") || scheme.equals("about") || scheme.equals("data")) {
          return false;
        }
        openOutside(uri);
        return true;
      }
    });

    setContentView(web);

    if (saved != null) {
      web.restoreState(saved);
    } else {
      loadApp();
    }
  }

  /**
   * The bundle is served over loopback, not from file://: an opaque origin
   * cannot start media, and a player that cannot start is the app failing.
   */
  private void loadApp() {
    try {
      if (server == null) server = new AssetServer(this);
      int port = server.start();
      web.loadUrl("http://127.0.0.1:" + port + "/index.html");
    } catch (Exception failed) {
      web.loadUrl("file:///android_asset/www/index.html");
    }
  }

  @Override
  protected void onDestroy() {
    if (server != null) server.stop();
    super.onDestroy();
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
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    web.saveState(out);
  }

  /** What the page keeps: the wird ticks and the settings, on this device only. */
  public class Bridge {
    private final SharedPreferences prefs;

    Bridge(Activity activity) {
      prefs = activity.getSharedPreferences("sabil", MODE_PRIVATE);
    }

    @JavascriptInterface
    public String get(String key) {
      return prefs.getString(key, null);
    }

    @JavascriptInterface
    public void set(String key, String value) {
      prefs.edit().putString(key, value).apply();
    }

    /** The About screen asks; the answer comes back through window.__sabilUpdate. */
    @JavascriptInterface
    public void setDrawerOpen(boolean open) {
      drawerOpen = open;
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
