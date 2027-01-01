package app.sabil.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.zip.Deflater;
import java.util.zip.GZIPInputStream;
import java.util.zip.Inflater;

/**
 * Sabil Android WebView shell.
 *
 * - Serves the offline web bundle from virtual HTTPS origin https://appassets.androidplatform.net/
 * - Serves disk-cached video & playlist thumbnails from /thumbs/v/<id>.jpg and /thumbs/p/<id>.jpg
 * - Allows YouTube embed origins inside the WebView and NEVER hands lessons off to an external app
 * - Bridges PlaybackService (foreground audio + MediaSession), Downloads (HTTP Range), and Updater
 */
public class MainActivity extends Activity {

  private static final String TAG = "Sabil";
  private static final String ASSET_HOST = "appassets.androidplatform.net";
  private static final String ASSET_ROOT = "www";
  private static final String APP_URL = "https://" + ASSET_HOST + "/index.html";
  private static final int REQ_NOTIFICATIONS = 101;
  private static final int REQ_FILE_CHOOSER = 102;

  private static volatile MainActivity activeActivity = null;

  private FrameLayout rootLayout;
  private SabilWebView web;
  private View customView;
  private WebChromeClient.CustomViewCallback customViewCallback;
  private ValueCallback<Uri[]> fileChooserCallback;
  private Updater updater;
  private LocationCompassHelper locationCompass;
  private volatile boolean drawerOpen = false;
  private volatile boolean playerExpanded = false;
  private volatile boolean tasbihActive = false;
  private volatile boolean mushafFullActive = false;

  private final StringBuilder log = new StringBuilder();
  private boolean usingVirtualOrigin = false;
  private int pageAttempts = 0;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    activeActivity = this;

    note("سبيل " + versionName() + " (" + versionCode() + ")");
    note("android " + Build.VERSION.RELEASE + " · api " + Build.VERSION.SDK_INT);

    if (Build.VERSION.SDK_INT >= 33) {
      if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, REQ_NOTIFICATIONS);
      }
    }

    rootLayout = new FrameLayout(this);
    rootLayout.setLayoutParams(new ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    web = new SabilWebView(this);
    // TEST-ONLY: فحص التخطيط على الجهاز عن طريق CDP. ما ينفعش يروح main.
    WebView.setWebContentsDebuggingEnabled(true);
    web.setLayoutParams(new FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    web.setBackgroundColor(Color.parseColor("#F4EDE1"));

    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(true);
    settings.setAllowContentAccess(false);
    settings.setSupportZoom(false);
    settings.setBuiltInZoomControls(false);
    // مقاس خط النظام: WebView بيفترض ١٠٠٪ وما بيتبعش إعداد المستخدم لوحده،
    // فبنحسبها من fontScale. الصفر مش قيمة صالحة (المدى ١..١٠٠٠) وبيخلي كل
    // النص يتّرسم بحجم صفر، فالصفحة بتطلع من غير كلام خالص.
    float fontScale = getResources().getConfiguration().fontScale;
    settings.setTextZoom(fontScale > 0f ? Math.round(100f * fontScale) : 100);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

    CookieManager cookies = CookieManager.getInstance();
    cookies.setAcceptCookie(true);
    cookies.setAcceptThirdPartyCookies(web, true);
    settings.setUserAgentString(
        "Mozilla/5.0 (Linux; Android 14; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) "
            + "Chrome/124.0.0.0 Mobile Safari/537.36");

    web.addJavascriptInterface(new Bridge(), "SabilNative");

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
        if (consoleMessage != null && consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
          note("js error: " + consoleMessage.message());
        }
        return super.onConsoleMessage(consoleMessage);
      }

      @Override
      public void onShowCustomView(View view, CustomViewCallback callback) {
        if (customView != null) {
          callback.onCustomViewHidden();
          return;
        }
        customView = view;
        customViewCallback = callback;
        rootLayout.addView(view, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setVisibility(View.GONE);
      }

      @Override
      public void onHideCustomView() {
        if (customView == null) return;
        rootLayout.removeView(customView);
        customView = null;
        if (customViewCallback != null) {
          customViewCallback.onCustomViewHidden();
          customViewCallback = null;
        }
        web.setVisibility(View.VISIBLE);
      }

      @Override
      public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams params) {
        if (fileChooserCallback != null) {
          fileChooserCallback.onReceiveValue(null);
          fileChooserCallback = null;
        }
        fileChooserCallback = filePathCallback;
        try {
          Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
          intent.addCategory(Intent.CATEGORY_OPENABLE);
          intent.setType("*/*");
          startActivityForResult(intent, REQ_FILE_CHOOSER);
          return true;
        } catch (Exception failed) {
          fileChooserCallback = null;
          note("file chooser failed: " + failed);
          return false;
        }
      }
    });

    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request == null ? null : request.getUrl();
        if (uri == null) return true;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        String path = uri.getPath() == null ? "" : uri.getPath();

        if (ASSET_HOST.equals(host)) return false;
        if (scheme.equals("file") || scheme.equals("about") || scheme.equals("data")) return false;
        // Allow YouTube embed frames inside the WebView; never hand off to external apps!
        if ("https".equals(scheme)
            && (host.equals("www.youtube.com") || host.equals("www.youtube-nocookie.com"))
            && path.startsWith("/embed/")) {
          return false;
        }
        note("blocked external navigation: " + host);
        return true;
      }

      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request == null ? null : request.getUrl();
        if (uri == null || uri.getHost() == null || !ASSET_HOST.equals(uri.getHost())) return null;
        String path = uri.getPath() == null ? "/" : uri.getPath();

        // Disk-cached thumbnails served from local cache dir so they work offline after first fetch!
        if (path.startsWith("/thumbs/v/") && path.endsWith(".jpg")) {
          String id = path.substring("/thumbs/v/".length(), path.length() - 4);
          File cached = ThumbCache.getVideoThumb(MainActivity.this, id);
          if (cached != null && cached.exists()) {
            try {
              return new WebResourceResponse("image/jpeg", null, new FileInputStream(cached));
            } catch (Exception ignored) {}
          }
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), null);
        }
        if (path.startsWith("/thumbs/p/") && path.endsWith(".jpg")) {
          String id = path.substring("/thumbs/p/".length(), path.length() - 4);
          File cached = ThumbCache.getSeriesThumb(MainActivity.this, id);
          if (cached != null && cached.exists()) {
            try {
              return new WebResourceResponse("image/jpeg", null, new FileInputStream(cached));
            } catch (Exception ignored) {}
          }
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), null);
        }

        // Bundled offline Hadith & Tafsir books (gzipped in APK assets/library/*.json.gz, decompressed lazily on demand!)
        if (path.startsWith("/library/") && path.endsWith(".json")) {
          String slug = path.substring("/library/".length(), path.length() - 5);
          if (slug.matches("[a-z0-9-]+")) {
            try {
              InputStream gz = new GZIPInputStream(getAssets().open("library/" + slug + ".json.gz"));
              return new WebResourceResponse("application/json", "utf-8", gz);
            } catch (Exception ignored) {
              try {
                return new WebResourceResponse("application/json", "utf-8", getAssets().open("library/" + slug + ".json"));
              } catch (Exception ignored2) {}
            }
          }
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), null);
        }

        String assetPath = ASSET_ROOT + path;
        try {
          return new WebResourceResponse(mimeFor(assetPath), "utf-8", getAssets().open(assetPath));
        } catch (Exception missing) {
          if (path.indexOf('.') < 0) {
            try {
              return new WebResourceResponse("text/html", "utf-8", getAssets().open(ASSET_ROOT + "/index.html"));
            } catch (Exception failed) {
              return null;
            }
          }
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), null);
        }
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request == null || !request.isForMainFrame()) return;
        note("page error: " + error.getDescription() + " (" + error.getErrorCode() + ")");
        if (usingVirtualOrigin && pageAttempts == 0) {
          pageAttempts++;
          note("falling back to bundled file");
          loadBundled();
          return;
        }
        showFailure("مش عارف يفتح الشاشة", "الشاشة ما اتحمّلتش من جوه التطبيق.");
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
          @Override
          public void run() {
            if (isFinishing() || isDestroyed() || web == null) return;
            view.evaluateJavascript(
                "(function(){var r=document.getElementById('root');return r?String(r.childElementCount):'-1'})()",
                new android.webkit.ValueCallback<String>() {
                  @Override
                  public void onReceiveValue(String value) {
                    String count = value == null ? "-1" : value.replace("\"", "");
                    if ("0".equals(count) || "-1".equals(count)) {
                      note("app rendered nothing (root children: " + count + ")");
                      if (usingVirtualOrigin && pageAttempts == 0) {
                        pageAttempts++;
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

    rootLayout.addView(web);
    setContentView(rootLayout);

    updater = new Updater(this);
    locationCompass = new LocationCompassHelper(this);

    if (saved != null) {
      web.restoreState(saved);
    } else {
      String query = getIntent() == null ? null : getIntent().getStringExtra("sabilQuery");
      loadApp(query);
    }
    updater.checkQuietly();
  }

  private void handleDiagnosticQuery(String query) {
    if (query == null) return;
    try {
      for (String part : query.split("&")) {
        int eq = part.indexOf('=');
        if (eq <= 0) continue;
        String key = part.substring(0, eq);
        String value = part.substring(eq + 1);
        if ("testalarm".equals(key)) {
          int seconds = 60;
          try {
            seconds = Integer.parseInt(value);
          } catch (Exception ignored) {}
          boolean withAdhan = query.contains("testadhan=1");
          AdhanScheduler.scheduleTest(MainActivity.this, seconds, withAdhan);
          note("test alarm scheduled in " + seconds + "s adhan=" + withAdhan);
        }
      }
    } catch (Exception ignored) {}
  }

  private void loadApp(String query) {
    handleDiagnosticQuery(query);
    usingVirtualOrigin = true;
    String url = query == null || query.isEmpty() ? APP_URL : APP_URL + "?" + query;
    note("loading " + url);
    web.loadUrl(url);
  }

  private void loadBundled() {
    usingVirtualOrigin = false;
    note("loading file:///android_asset/www/index.html");
    web.loadUrl("file:///android_asset/www/index.html");
  }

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

  private void showFailure(final String title, final String detail) {
    runOnUiThread(new Runnable() {
      @Override
      public void run() {
        TextView text = new TextView(MainActivity.this);
        text.setText(title + "\n\n" + detail + "\n\nتفاصيل التشخيص:\n\n" + log);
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

  private void dispatchService(Intent intent, boolean foreground) {
    try {
      if (foreground && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        startForegroundService(intent);
      } else {
        startService(intent);
      }
    } catch (Exception failed) {
      note("service dispatch failed: " + failed);
    }
  }

  static void dispatchWebMediaCommand(final String cmd, final long arg) {
    final MainActivity act = activeActivity;
    if (act == null || act.web == null) return;
    act.runOnUiThread(new Runnable() {
      @Override
      public void run() {
        if (act.web == null) return;
        String quoted = JSONObject.quote(cmd == null ? "" : cmd);
        act.web.evaluateJavascript(
            "if(window.__sabilWebMediaCmd)window.__sabilWebMediaCmd(" + quoted + "," + arg + ");",
            null
        );
      }
    });
  }

  /**
   * Keeps the official YouTube embed playing audio when the user turns off the
   * screen or switches apps — ONLY while audio playback is active, returning to
   * normal power-saving visibility immediately on pause/stop.
   */
  private static final class SabilWebView extends WebView {
    private volatile boolean keepPlayingInBackground = false;
    private int realVisibility = View.VISIBLE;

    SabilWebView(Context context) {
      super(context);
    }

    void setKeepPlayingInBackground(boolean keep) {
      if (keepPlayingInBackground == keep) return;
      keepPlayingInBackground = keep;
      if (!keep && realVisibility != View.VISIBLE) {
        super.dispatchWindowVisibilityChanged(realVisibility);
        super.onWindowVisibilityChanged(realVisibility);
      }
    }

    @Override
    public void dispatchWindowVisibilityChanged(int visibility) {
      realVisibility = visibility;
      if (keepPlayingInBackground && visibility != View.VISIBLE) {
        super.dispatchWindowVisibilityChanged(View.VISIBLE);
        return;
      }
      super.dispatchWindowVisibilityChanged(visibility);
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
      realVisibility = visibility;
      if (keepPlayingInBackground && visibility != View.VISIBLE) {
        super.onWindowVisibilityChanged(View.VISIBLE);
        return;
      }
      super.onWindowVisibilityChanged(visibility);
    }
  }

  @Override
  public boolean onKeyDown(int keyCode, KeyEvent event) {
    if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
      if (AdhanService.isRingingNow()) {
        try {
          Intent stop = new Intent(MainActivity.this, AdhanService.class);
          stop.setAction(AdhanService.ACTION_STOP);
          startService(stop);
        } catch (Exception ignored) {}
        return true;
      }
      if (tasbihActive && web != null) {
        web.evaluateJavascript("if(window.__sabilTasbihStep)window.__sabilTasbihStep();", null);
        return true;
      }
      if (mushafFullActive && web != null) {
        int delta = keyCode == KeyEvent.KEYCODE_VOLUME_DOWN ? 1 : -1;
        web.evaluateJavascript("if(window.__sabilMushafTurn)window.__sabilMushafTurn(" + delta + ");", null);
        return true;
      }
    }
    return super.onKeyDown(keyCode, event);
  }

  @SuppressWarnings("deprecation")
  private void applyImmersiveMode(boolean on) {
    Window w = getWindow();
    if (w == null) return;
    View decor = w.getDecorView();
    // وضع القراءة: الشاشة كلها للصفحة.
    // ١) النافذة بتدخل منطقة الكاميرا/النوتش — من غير كده أندرويد بيسيب شريط أسود فوق
    //    والصفحة بتبدأ تحته (شريط فاضي فوق شريط الأدوات).
    // ٢) الشريط العلوي بس هو اللي بيتخفي؛ شريط التنقل بيفضل ظاهر لأن إخفاءه هو اللي
    //    بيخلي أندرويد يفتح شرح «Viewing full screen» فوق أول تلت الشاشة — مكان زراير
    //    خروج/تلاوة/⋮ بالظبط.
    if (Build.VERSION.SDK_INT >= 28) {
      WindowManager.LayoutParams lp = w.getAttributes();
      lp.layoutInDisplayCutoutMode = on
          ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
          : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
      w.setAttributes(lp);
    }
    if (on) {
      if (Build.VERSION.SDK_INT >= 30) {
        WindowInsetsController ctrl = w.getInsetsController();
        if (ctrl != null) {
          ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_DEFAULT);
          ctrl.hide(WindowInsets.Type.statusBars());
        }
      } else {
        w.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (decor != null) {
          decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
      }
    } else {
      w.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
      if (decor != null) decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
      if (Build.VERSION.SDK_INT >= 30) {
        WindowInsetsController ctrl = w.getInsetsController();
        if (ctrl != null) {
          ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_DEFAULT);
          ctrl.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
        }
      }
    }
    // إعادة حساب الحدود فورًا بعد تغيير الشرائط، عشان الويب فيو ياخد الارتفاع الجديد
    // وميفضلش محجوز له شريط فوق.
    if (decor != null) decor.requestApplyInsets();
    if (web != null) web.requestLayout();
  }

  @Override
  public void onBackPressed() {
    if (customView != null) {
      rootLayout.removeView(customView);
      customView = null;
      if (customViewCallback != null) {
        customViewCallback.onCustomViewHidden();
        customViewCallback = null;
      }
      web.setVisibility(View.VISIBLE);
      return;
    }
    if (mushafFullActive) {
      mushafFullActive = false;
      applyImmersiveMode(false);
      web.evaluateJavascript("window.__sabilExitMushafFull && window.__sabilExitMushafFull()", null);
      return;
    }
    if (drawerOpen) {
      drawerOpen = false;
      web.evaluateJavascript("window.__sabilCloseDrawer && window.__sabilCloseDrawer()", null);
      return;
    }
    if (playerExpanded) {
      playerExpanded = false;
      web.evaluateJavascript("window.__sabilMinimizePlayer && window.__sabilMinimizePlayer()", null);
      return;
    }
    super.onBackPressed();
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    if (requestCode == REQ_FILE_CHOOSER) {
      ValueCallback<Uri[]> cb = fileChooserCallback;
      fileChooserCallback = null;
      if (cb != null) {
        Uri[] uris = null;
        if (resultCode == RESULT_OK && data != null) {
          Uri single = data.getData();
          if (single != null) uris = new Uri[] { single };
        }
        cb.onReceiveValue(uris);
      }
      return;
    }
    super.onActivityResult(requestCode, resultCode, data);
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    web.saveState(out);
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    String query = intent == null ? null : intent.getStringExtra("sabilQuery");
    if (query != null && !query.isEmpty() && web != null) {
      final String quoted = JSONObject.quote(query);
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (web != null) {
            web.evaluateJavascript(
                "if(window.__sabilNavigate)window.__sabilNavigate(" + quoted + ");",
                null
            );
          }
        }
      });
    }
  }

  @Override
  public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    if (locationCompass != null) {
      locationCompass.onPermissionResult(requestCode, grantResults);
    }
  }

  @Override
  protected void onPause() {
    if (locationCompass != null) {
      locationCompass.stopCompass();
    }
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    if (locationCompass != null) {
      locationCompass.destroy();
    }
    if (web != null) {
      web.setKeepPlayingInBackground(false);
    }
    if (activeActivity == this) activeActivity = null;
    super.onDestroy();
  }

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

    @JavascriptInterface
    public void setPlayerExpanded(boolean expanded) {
      playerExpanded = expanded;
    }

    @JavascriptInterface
    public void setKeepScreenOn(final boolean on) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          Window w = getWindow();
          if (w == null) return;
          if (on) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
          else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
      });
    }

    /** Sync official in-app embed audio playback with lock-screen MediaSession & background keep-alive. */
    @JavascriptInterface
    public void webMediaState(final String title, final String subtitle, final boolean playing,
        final long positionMs, final long durationMs, final float speed) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (web != null) web.setKeepPlayingInBackground(playing);
        }
      });
      // If PlaybackService is already alive in web-bridge mode, update it directly in-process
      // to avoid Android 12+ background startForegroundService() restrictions!
      if (PlaybackService.tryUpdateWebStateDirect(
          title == null ? "" : title,
          subtitle == null ? "" : subtitle,
          playing,
          Math.max(0L, positionMs),
          Math.max(0L, durationMs),
          speed > 0f ? speed : 1f)) {
        return;
      }
      // Never start a brand-new ForegroundService just to announce a paused state.
      if (!playing) return;
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(PlaybackService.ACTION_WEB_STATE);
      intent.putExtra("title", title == null ? "" : title);
      intent.putExtra("subtitle", subtitle == null ? "" : subtitle);
      intent.putExtra("playing", true);
      intent.putExtra("positionMs", Math.max(0L, positionMs));
      intent.putExtra("durationMs", Math.max(0L, durationMs));
      intent.putExtra("speed", speed > 0f ? speed : 1f);
      dispatchService(intent, true);
    }

    @JavascriptInterface
    public void webMediaStop() {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (web != null) web.setKeepPlayingInBackground(false);
        }
      });
      command(PlaybackService.ACTION_WEB_STOP);
    }

    @JavascriptInterface
    public void setTheme(final String theme) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          String bgHex = "#F4EDE1";
          String barHex = "#14213D";
          if ("dark".equals(theme)) {
            bgHex = "#0F1729";
            barHex = "#0B1220";
          } else if ("emerald".equals(theme)) {
            bgHex = "#EFF5F1";
            barHex = "#0F3D2E";
          } else if ("andalus".equals(theme)) {
            bgHex = "#0B1915";
            barHex = "#07120F";
          } else if ("oled".equals(theme)) {
            bgHex = "#000000";
            barHex = "#000000";
          } else if ("sepia".equals(theme)) {
            bgHex = "#EFE4CE";
            barHex = "#3A281A";
          }
          int bg = Color.parseColor(bgHex);
          int bar = Color.parseColor(barHex);
          web.setBackgroundColor(bg);
          Window w = getWindow();
          if (w != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            w.setStatusBarColor(bar);
            w.setNavigationBarColor(bar);
          }
        }
      });
    }

    @JavascriptInterface
    public boolean copyText(final String text) {
      try {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm == null) return false;
        cm.setPrimaryClip(ClipData.newPlainText("سبيل", text));
        return true;
      } catch (Exception ignored) {
        return false;
      }
    }

    /** Decode a PNG dataUrl and save it natively to Android's Pictures/Sabil gallery (zero permissions on API 29+). */
    @JavascriptInterface
    public String saveImage(final String dataUrl, final String suggestedName) {
      try {
        byte[] bytes = decodePngDataUrl(dataUrl);
        if (bytes == null || bytes.length == 0) {
          return "{\"ok\":false,\"error\":\"بيانات الصورة غير صالحة.\"}";
        }
        String safeName = (suggestedName == null || suggestedName.trim().isEmpty())
            ? ("sabil-card-" + System.currentTimeMillis() + ".png")
            : suggestedName.replaceAll("[^A-Za-z0-9._-]", "_");
        if (!safeName.endsWith(".png")) safeName = safeName + ".png";

        if (Build.VERSION.SDK_INT >= 29) {
          ContentResolver resolver = getContentResolver();
          ContentValues values = new ContentValues();
          values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
          values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
          values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Sabil");
          values.put(MediaStore.Images.Media.IS_PENDING, 1);
          Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
          if (uri == null) {
            return "{\"ok\":false,\"error\":\"تعذر إنشاء ملف الصورة في المعرض.\"}";
          }
          OutputStream os = resolver.openOutputStream(uri);
          if (os == null) {
            return "{\"ok\":false,\"error\":\"تعذر فتح ملف الصورة للكتابة.\"}";
          }
          try {
            os.write(bytes);
            os.flush();
          } finally {
            os.close();
          }
          ContentValues done = new ContentValues();
          done.put(MediaStore.Images.Media.IS_PENDING, 0);
          resolver.update(uri, done, null, null);
          return "{\"ok\":true,\"path\":\"المعرض (Pictures/Sabil)\"}";
        } else {
          File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
          if (dir == null) dir = getCacheDir();
          if (!dir.exists()) dir.mkdirs();
          File out = new File(dir, safeName);
          FileOutputStream fos = new FileOutputStream(out);
          try {
            fos.write(bytes);
            fos.flush();
          } finally {
            fos.close();
          }
          MediaScannerConnection.scanFile(MainActivity.this, new String[] { out.getAbsolutePath() }, new String[] { "image/png" }, null);
          return "{\"ok\":true,\"path\":" + JSONObject.quote(out.getName()) + "}";
        }
      } catch (Exception failed) {
        note("saveImage failed: " + failed);
        return "{\"ok\":false,\"error\":\"مقدرتش أحفظ البطاقة في المعرض.\"}";
      }
    }

    /** Decode a PNG dataUrl into cache and open Android's native Share Sheet (WhatsApp, Telegram, etc.). */
    @JavascriptInterface
    public String shareImage(final String dataUrl, final String suggestedName) {
      try {
        byte[] bytes = decodePngDataUrl(dataUrl);
        if (bytes == null || bytes.length == 0) {
          return "{\"ok\":false,\"error\":\"بيانات الصورة غير صالحة.\"}";
        }
        File out = ApkProvider.cardFileFor(MainActivity.this);
        FileOutputStream fos = new FileOutputStream(out);
        try {
          fos.write(bytes);
          fos.flush();
        } finally {
          fos.close();
        }
        final Uri uri = ApkProvider.cardUriFor(MainActivity.this);
        runOnUiThread(new Runnable() {
          @Override
          public void run() {
            try {
              Intent intent = new Intent(Intent.ACTION_SEND);
              intent.setType("image/png");
              intent.putExtra(Intent.EXTRA_STREAM, uri);
              intent.setClipData(ClipData.newRawUri("بطاقة من سبيل", uri));
              intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
              Intent chooser = Intent.createChooser(intent, "مشاركة البطاقة");
              chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
              startActivity(chooser);
            } catch (Exception err) {
              note("share chooser failed: " + err);
            }
          }
        });
        return "{\"ok\":true}";
      } catch (Exception failed) {
        note("shareImage failed: " + failed);
        return "{\"ok\":false,\"error\":\"مقدرتش أفتح نافذة المشاركة.\"}";
      }
    }

    private byte[] decodePngDataUrl(String dataUrl) {
      if (dataUrl == null || dataUrl.isEmpty()) return null;
      int comma = dataUrl.indexOf(',');
      String b64 = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
      return Base64.decode(b64, Base64.DEFAULT);
    }

    /** Raw deflate + base64url for interoperable سبيل: / سبيل-ختمة: codes with Desktop. */
    @JavascriptInterface
    public String deflateBase64(String input) {
      try {
        byte[] data = input.getBytes("UTF-8");
        Deflater deflater = new Deflater(Deflater.DEFAULT_COMPRESSION, true);
        deflater.setInput(data);
        deflater.finish();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[1024];
        while (!deflater.finished()) {
          int count = deflater.deflate(buf);
          if (count <= 0) break;
          out.write(buf, 0, count);
        }
        deflater.end();
        return Base64.encodeToString(out.toByteArray(), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
      } catch (Exception ignored) {
        return "";
      }
    }

    @JavascriptInterface
    public String inflateBase64(String b64) {
      try {
        byte[] compressed = Base64.decode(b64, Base64.URL_SAFE | Base64.NO_WRAP);
        Inflater inflater = new Inflater(true);
        inflater.setInput(compressed);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[1024];
        while (!inflater.finished()) {
          int count = inflater.inflate(buf);
          if (count <= 0) break;
          out.write(buf, 0, count);
        }
        inflater.end();
        return out.toString("UTF-8");
      } catch (Exception ignored) {
        return "";
      }
    }

    @JavascriptInterface
    public String diagnostics() {
      return "origin: " + (usingVirtualOrigin ? "https://" + ASSET_HOST + " (media enabled)" : "file:// fallback")
          + "\n" + log;
    }

    @JavascriptInterface
    public boolean playbackFromServer() {
      return usingVirtualOrigin;
    }

    @JavascriptInterface
    public String appVersion() {
      return versionName();
    }

    /* ---- thumbnails cache ---- */

    @JavascriptInterface
    public long thumbCacheBytes() {
      return ThumbCache.totalBytes(MainActivity.this);
    }

    @JavascriptInterface
    public void clearThumbCache() {
      ThumbCache.clear(MainActivity.this);
    }

    /* ---- downloads (licensed HTTP with Range resume) ---- */

    @JavascriptInterface
    public void downloadStart(String url, String name) {
      Downloads.start(MainActivity.this, url, name);
    }

    @JavascriptInterface
    public void downloadStartMeta(String url, String name, String title, String subtitle) {
      Downloads.startWithMeta(MainActivity.this, url, name, title, subtitle);
    }

    @JavascriptInterface
    public void downloadCancel(String name) {
      Downloads.cancel(MainActivity.this, name);
    }

    @JavascriptInterface
    public void downloadRetry(String name) {
      Downloads.retry(MainActivity.this, name);
    }

    @JavascriptInterface
    public String downloadList() {
      return Downloads.list(MainActivity.this);
    }

    @JavascriptInterface
    public long downloadTotalBytes() {
      return Downloads.totalBytes(MainActivity.this);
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

    /* ---- native HTTPS GET (CORS-free for channel/series public listings) ---- */

    @JavascriptInterface
    public String httpGet(String url) {
      HttpURLConnection connection = null;
      try {
        URL target = new URL(url);
        if (!"https".equals(target.getProtocol())) return "";
        connection = (HttpURLConnection) target.openConnection();
        connection.setConnectTimeout(9000);
        connection.setReadTimeout(10000);
        connection.setRequestProperty("User-Agent",
            "Mozilla/5.0 (Linux; Android 14; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36");
        connection.setRequestProperty("Accept-Language", "ar,en;q=0.5");
        int code = connection.getResponseCode();
        if (code < 200 || code >= 300) {
          note("http " + code + " for " + target.getHost());
          return "";
        }
        InputStream stream = connection.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        int total = 0;
        while ((read = stream.read(buffer)) > 0) {
          out.write(buffer, 0, read);
          total += read;
          if (total > 4 * 1024 * 1024) break;
        }
        stream.close();
        return out.toString("UTF-8");
      } catch (Exception failed) {
        note("http failed: " + failed);
        return "";
      } finally {
        if (connection != null) connection.disconnect();
      }
    }

    /* ---- foreground PlaybackService ---- */

    @JavascriptInterface
    public void playQueue(String queueJson, int index) {
      playQueueAt(queueJson, index, System.currentTimeMillis(), 0);
    }

    @JavascriptInterface
    public void playQueueAt(String queueJson, int index, long token, long startPositionMs) {
      playQueueWithVolume(queueJson, index, token, startPositionMs, -1f);
    }

    @JavascriptInterface
    public void playQueueWithVolume(String queueJson, int index, long token, long startPositionMs, float volume) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (web != null) web.setKeepPlayingInBackground(false);
        }
      });
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(PlaybackService.ACTION_PLAY);
      intent.putExtra("queue", queueJson);
      intent.putExtra("index", index);
      intent.putExtra("token", token);
      intent.putExtra("startPositionMs", startPositionMs);
      if (volume >= 0f && volume <= 1f) {
        intent.putExtra("volume", volume);
      }
      dispatchService(intent, true);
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
      dispatchService(intent, false);
    }

    @JavascriptInterface
    public void playerSpeed(float speed) {
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(PlaybackService.ACTION_SPEED);
      intent.putExtra("speed", speed);
      dispatchService(intent, false);
    }

    @JavascriptInterface
    public void playerVolume(float volume) {
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(PlaybackService.ACTION_VOLUME);
      intent.putExtra("volume", volume);
      dispatchService(intent, false);
    }

    @JavascriptInterface
    public void playerStop() {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (web != null) web.setKeepPlayingInBackground(false);
        }
      });
      command(PlaybackService.ACTION_STOP);
    }

    @JavascriptInterface
    public String playerState() {
      return PlaybackService.Snapshot.toJson();
    }

    @JavascriptInterface
    public String lastPlaybackState() {
      return PlaybackService.readSavedState(MainActivity.this);
    }

    private void command(String action) {
      Intent intent = new Intent(MainActivity.this, PlaybackService.class);
      intent.setAction(action);
      dispatchService(intent, false);
    }

    private void emitUpdateResult(final String json) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          String quoted = JSONObject.quote(json);
          web.evaluateJavascript(
              "if(window.__sabilUpdate)window.__sabilUpdate(" + quoted + ");"
              + "if(window.__sabilUpdateStatus)window.__sabilUpdateStatus(" + quoted + ");",
              null
          );
        }
      });
    }

    @JavascriptInterface
    public void checkUpdate() {
      updater.checkForWeb(new Updater.Callback() {
        @Override
        public void onResult(final String json) {
          emitUpdateResult(json);
        }
      });
    }

    @JavascriptInterface
    public void checkUpdateQuiet() {
      updater.checkQuietlyForWeb(new Updater.Callback() {
        @Override
        public void onResult(final String json) {
          emitUpdateResult(json);
        }
      });
    }

    @JavascriptInterface
    public void installUpdate() {
      updater.installLatest();
    }

    /* ---- On-device GPS, live magnetic Qibla compass & offline Adhan alarms ---- */

    @JavascriptInterface
    public void requestLocation() {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (locationCompass == null) return;
          locationCompass.requestLocation(new LocationCompassHelper.LocationCallback() {
            @Override
            public void onResult(final String json) {
              runOnUiThread(new Runnable() {
                @Override
                public void run() {
                  if (web == null) return;
                  web.evaluateJavascript(
                      "if(window.__sabilLocationResult)window.__sabilLocationResult(" + JSONObject.quote(json) + ");",
                      null
                  );
                }
              });
            }
          });
        }
      });
    }

    @JavascriptInterface
    public void startCompass() {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (locationCompass == null) return;
          locationCompass.startCompass(new LocationCompassHelper.CompassCallback() {
            @Override
            public void onHeading(final float trueNorthDeg, final int accuracy) {
              runOnUiThread(new Runnable() {
                @Override
                public void run() {
                  if (web == null) return;
                  web.evaluateJavascript(
                      "if(window.__sabilCompassHeading)window.__sabilCompassHeading(" + trueNorthDeg + "," + accuracy + ");",
                      null
                  );
                }
              });
            }
          });
        }
      });
    }

    @JavascriptInterface
    public void stopCompass() {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (locationCompass != null) locationCompass.stopCompass();
        }
      });
    }

    @JavascriptInterface
    public void scheduleAlarms(String alarmsJson) {
      AdhanScheduler.scheduleFromJson(MainActivity.this, alarmsJson);
    }

    @JavascriptInterface
    public void stopAdhan() {
      try {
        Intent stop = new Intent(MainActivity.this, AdhanService.class);
        stop.setAction(AdhanService.ACTION_STOP);
        startService(stop);
      } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public boolean isAdhanRinging() {
      return AdhanService.isRingingNow();
    }

    @JavascriptInterface
    public void setTasbihActive(boolean active) {
      tasbihActive = active;
    }

    @JavascriptInterface
    public void setMushafFullActive(boolean active) {
      mushafFullActive = active;
    }

    @JavascriptInterface
    public void setImmersiveMode(final boolean on) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          applyImmersiveMode(on);
        }
      });
    }

    @JavascriptInterface
    public void updateWidgetSummary(String summaryJson) {
      SabilPrayerWidget.saveSummaryAndRefresh(MainActivity.this, summaryJson);
    }

    @JavascriptInterface
    public String consumeNativeMarkedPrayers() {
      return AdhanReceiver.consumeMarkedJson(MainActivity.this);
    }

    @JavascriptInterface
    public void vibrateShort() {
      try {
        Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        if (Build.VERSION.SDK_INT >= 26) {
          v.vibrate(VibrationEffect.createOneShot(20L, VibrationEffect.DEFAULT_AMPLITUDE));
        } else {
          v.vibrate(20L);
        }
      } catch (Exception ignored) {}
    }

    /** Save a JSON backup file natively into Android Downloads (zero permissions on API 29+). */
    @JavascriptInterface
    public String saveBackupFile(final String jsonContent, final String suggestedName) {
      try {
        if (jsonContent == null || jsonContent.isEmpty()) {
          return "{\"ok\":false,\"error\":\"بيانات النسخة الاحتياطية فاضية.\"}";
        }
        byte[] bytes = jsonContent.getBytes("UTF-8");
        String safeName = (suggestedName == null || suggestedName.trim().isEmpty())
            ? ("sabil-backup-" + System.currentTimeMillis() + ".json")
            : suggestedName.replaceAll("[^A-Za-z0-9._-]", "_");
        if (!safeName.endsWith(".json")) safeName = safeName + ".json";

        if (Build.VERSION.SDK_INT >= 29) {
          ContentResolver resolver = getContentResolver();
          ContentValues values = new ContentValues();
          values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
          values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
          values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Sabil");
          values.put(MediaStore.Downloads.IS_PENDING, 1);
          Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
          if (uri == null) {
            return "{\"ok\":false,\"error\":\"تعذر إنشاء ملف النسخة الاحتياطية في التنزيلات.\"}";
          }
          OutputStream os = resolver.openOutputStream(uri);
          if (os == null) {
            return "{\"ok\":false,\"error\":\"تعذر فتح ملف النسخة الاحتياطية للكتابة.\"}";
          }
          try {
            os.write(bytes);
            os.flush();
          } finally {
            os.close();
          }
          ContentValues done = new ContentValues();
          done.put(MediaStore.Downloads.IS_PENDING, 0);
          resolver.update(uri, done, null, null);
          return "{\"ok\":true,\"path\":\"Downloads/Sabil/" + safeName + "\"}";
        } else {
          File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
          if (dir == null) dir = getCacheDir();
          if (!dir.exists()) dir.mkdirs();
          File out = new File(dir, safeName);
          FileOutputStream fos = new FileOutputStream(out);
          try {
            fos.write(bytes);
            fos.flush();
          } finally {
            fos.close();
          }
          return "{\"ok\":true,\"path\":" + JSONObject.quote(out.getName()) + "}";
        }
      } catch (Exception failed) {
        note("saveBackupFile failed: " + failed);
        return "{\"ok\":false,\"error\":\"مقدرتش أحفظ ملف النسخة الاحتياطية.\"}";
      }
    }

    /** Whether Android currently allows exact alarms for this app. */
    @JavascriptInterface
    public boolean canScheduleExactAlarms() {
      return AdhanScheduler.canScheduleExact(MainActivity.this);
    }

    /** Ask Android for the exact-alarm permission, which is what makes a closed app wake on time. */
    @JavascriptInterface
    public boolean requestExactAlarmPermission() {
      try {
        if (Build.VERSION.SDK_INT < 31) return true;
        runOnUiThread(new Runnable() {
          @Override
          public void run() {
            try {
              Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
              intent.setData(Uri.parse("package:" + getPackageName()));
              intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
              startActivity(intent);
            } catch (Exception fallback) {
              openBatteryOptimizationSettings();
            }
          }
        });
        return true;
      } catch (Exception ignored) {
        return false;
      }
    }

    /** Ask to be exempted from battery optimization, the other half of a reminder that survives the night. */
    @JavascriptInterface
    public boolean requestIgnoreBatteryOptimizations() {
      try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        runOnUiThread(new Runnable() {
          @Override
          public void run() {
            try {
              Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
              intent.setData(Uri.parse("package:" + getPackageName()));
              intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
              startActivity(intent);
            } catch (Exception fallback) {
              openBatteryOptimizationSettings();
            }
          }
        });
        return true;
      } catch (Exception ignored) {
        return false;
      }
    }

    /** Fire a real reminder through AlarmManager in a few seconds, so the closed-app path can be checked. */
    @JavascriptInterface
    public void scheduleTestAlarm(int seconds) {
      AdhanScheduler.scheduleTest(MainActivity.this, seconds);
    }

    /** Check whether Android/OEM battery optimization is currently restricting Sabil in background. */
    @JavascriptInterface
    public boolean isIgnoringBatteryOptimizations() {
      try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        return pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
      } catch (Exception ignored) {
        return true;
      }
    }

    /** Open Android's own system Battery Optimization settings for Sabil so OEMs never kill background audio. */
    @JavascriptInterface
    public boolean openBatteryOptimizationSettings() {
      try {
        runOnUiThread(new Runnable() {
          @Override
          public void run() {
            try {
              Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
              intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
              startActivity(intent);
            } catch (Exception fallback) {
              try {
                Intent appInfo = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                appInfo.setData(Uri.parse("package:" + getPackageName()));
                appInfo.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(appInfo);
              } catch (Exception ignored) {}
            }
          }
        });
        return true;
      } catch (Exception ignored) {
        return false;
      }
    }

    @JavascriptInterface
    public void vibrateMilestone() {
      try {
        Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        long[] pattern = new long[] { 0L, 28L, 48L, 42L };
        if (Build.VERSION.SDK_INT >= 26) {
          v.vibrate(VibrationEffect.createWaveform(pattern, -1));
        } else {
          v.vibrate(pattern, -1);
        }
      } catch (Exception ignored) {}
    }
  }
}
