package app.sabil.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

/**
 * In-app updater against GitHub Releases for ahmed-el5hatib/sabil-android.
 *
 * Queues concurrent callbacks so a manual check initiated while the silent launch
 * check is still running always receives a clear Arabic result instead of hanging.
 */
public class Updater {

  interface Callback {
    void onResult(String json);
  }

  private final Activity activity;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final Object lock = new Object();
  private boolean checking = false;
  private final List<Callback> pendingCallbacks = new ArrayList<>();
  private volatile UpdateChecker.Release latestRelease = null;

  Updater(Activity activity) {
    this.activity = activity;
  }

  int installedCode() {
    try {
      return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionCode;
    } catch (Exception ignored) {
      return 0;
    }
  }

  String installedName() {
    try {
      return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName;
    } catch (Exception ignored) {
      return "";
    }
  }

  void checkQuietly() {
    run(false, true, null);
  }

  void checkQuietlyForWeb(Callback callback) {
    run(false, false, callback);
  }

  void checkForWeb(Callback callback) {
    run(true, true, callback);
  }

  void installLatest() {
    final UpdateChecker.Release cached = latestRelease;
    if (cached != null) {
      ui.post(new Runnable() {
        @Override
        public void run() {
          download(cached);
        }
      });
      return;
    }
    checkForWeb(null);
  }

  private void run(final boolean interactive, final boolean showDialog, final Callback callback) {
    synchronized (lock) {
      if (callback != null) pendingCallbacks.add(callback);
      if (checking) return;
      checking = true;
    }
    new Thread(new Runnable() {
      @Override
      public void run() {
        UpdateChecker.Release found = null;
        String failure = null;
        try {
          found = UpdateChecker.newest(UpdateChecker.fetchFeed(), installedCode());
        } catch (Exception error) {
          failure = error.getClass().getSimpleName();
        }
        latestRelease = found;
        final UpdateChecker.Release release = found;
        final String why = failure;
        final List<Callback> deliver;
        synchronized (lock) {
          deliver = new ArrayList<>(pendingCallbacks);
          pendingCallbacks.clear();
          checking = false;
        }
        final String payload = describe(release, why);

        ui.post(new Runnable() {
          @Override
          public void run() {
            for (Callback cb : deliver) {
              try { cb.onResult(payload); } catch (Exception ignored) {}
            }
            if (release != null && showDialog) offer(release);
            else if (interactive && deliver.isEmpty()) {
              Toast.makeText(activity, "إنت على آخر نسخة.", Toast.LENGTH_SHORT).show();
            }
          }
        });
      }
    }).start();
  }

  private String describe(UpdateChecker.Release release, String failure) {
    try {
      JSONObject json = new JSONObject();
      if (release != null) {
        json.put("status", "available");
        json.put("version", release.versionName);
        json.put("notes", notes(release));
      } else if (failure != null) {
        json.put("status", "error");
        json.put("message", "مش عارف يسأل عن التحديث دلوقتي. اتأكد من النت وجرّب تاني.");
      } else {
        json.put("status", "latest");
        json.put("version", installedName());
      }
      return json.toString();
    } catch (Exception ignored) {
      return "{\"status\":\"error\",\"message\":\"حصلت مشكلة في قراءة حالة التحديث.\"}";
    }
  }

  private String notes(UpdateChecker.Release release) {
    String body = release.notes == null ? "" : release.notes.trim();
    return body.isEmpty() ? "فيه نسخة أحدث من سبيل." : body;
  }

  private void offer(final UpdateChecker.Release release) {
    if (activity.isFinishing()) return;
    new AlertDialog.Builder(activity)
        .setTitle("نسخة جديدة " + release.versionName)
        .setMessage(notes(release))
        .setPositiveButton("نزّلها", new DialogInterface.OnClickListener() {
          @Override
          public void onClick(DialogInterface dialog, int which) {
            download(release);
          }
        })
        .setNegativeButton("بعدين", null)
        .show();
  }

  private void download(final UpdateChecker.Release release) {
    final ProgressDialog progress = new ProgressDialog(activity);
    progress.setMessage("بينزّل النسخة الجديدة…");
    progress.setCancelable(false);
    progress.show();

    new Thread(new Runnable() {
      @Override
      public void run() {
        String problem = null;
        File target = ApkProvider.fileFor(activity);
        try {
          fetch(release.apkUrl, target);
          problem = verify(target);
        } catch (Exception error) {
          problem = "التنزيل وقف في النص. جرّب تاني.";
        }
        final String failure = problem;
        ui.post(new Runnable() {
          @Override
          public void run() {
            try { progress.dismiss(); } catch (Exception ignored) {}
            if (failure != null) {
              new AlertDialog.Builder(activity)
                  .setTitle("التحديث مش جاهز")
                  .setMessage(failure)
                  .setPositiveButton("تمام", null)
                  .show();
              return;
            }
            install();
          }
        });
      }
    }).start();
  }

  private void fetch(String url, File target) throws Exception {
    HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
    connection.setConnectTimeout(15000);
    connection.setReadTimeout(30000);
    connection.setRequestProperty("User-Agent", "Sabil-Android");
    try {
      if (connection.getResponseCode() != 200) throw new IllegalStateException("HTTP " + connection.getResponseCode());
      InputStream in = connection.getInputStream();
      FileOutputStream out = new FileOutputStream(target);
      byte[] buffer = new byte[16384];
      int read;
      while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
      out.flush();
      out.close();
      in.close();
    } finally {
      connection.disconnect();
    }
  }

  private String verify(File apk) {
    PackageManager manager = activity.getPackageManager();
    PackageInfo archive = manager.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
    if (archive == null) return "الملف اللي نزل مش تطبيق صالح. جرّب تاني.";
    if (archive.versionCode <= installedCode()) return "النسخة اللي نزلت مش أحدث من اللي عندك.";
    if (!sameSigner(archive)) return "النسخة الجديدة متوقّعة بمفتاح مختلف، فالأندرويد هيرفض يثبّتها.";
    return null;
  }

  private boolean sameSigner(PackageInfo archive) {
    try {
      PackageManager manager = activity.getPackageManager();
      PackageInfo installed = manager.getPackageInfo(activity.getPackageName(), PackageManager.GET_SIGNATURES);
      if (archive.signatures == null || installed.signatures == null) return false;
      if (archive.signatures.length == 0 || installed.signatures.length == 0) return false;
      return archive.signatures[0].toCharsString().equals(installed.signatures[0].toCharsString());
    } catch (Exception ignored) {
      return false;
    }
  }

  private void install() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        && !activity.getPackageManager().canRequestPackageInstalls()) {
      new AlertDialog.Builder(activity)
          .setTitle("محتاج إذن التثبيت")
          .setMessage("أندرويد بيسأل مرة واحدة: اسمح لسبيل يثبّت التحديث، وبعدها التحديثات تبقى على طول.")
          .setPositiveButton("افتح الإعدادات", new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface dialog, int which) {
              try {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName()));
                activity.startActivity(settings);
              } catch (Exception ignored) {}
            }
          })
          .setNegativeButton("بعدين", null)
          .show();
      return;
    }

    Intent install = new Intent(Intent.ACTION_VIEW);
    install.setDataAndType(ApkProvider.uriFor(activity), "application/vnd.android.package-archive");
    install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    activity.startActivity(install);
  }
}
