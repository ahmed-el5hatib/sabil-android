package app.sabil.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.util.Log;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

/**
 * Short-lived foreground service that plays the bundled offline Adhan MP3 even
 * when the phone screen is locked or the app is closed, with:
 * - Smooth 5-second volume fade-in (so Fajr never startles)
 * - Side Volume Up/Down hardware button silence even with screen locked
 * - Optional Flip-to-Silence (accelerometer active ONLY while ringing -> 0% idle battery)
 * - Notification actions ("إيقاف الأذان", "تمت الصلاة ✓") + swipe-to-dismiss stop
 */
public class AdhanService extends Service {

  static final String ACTION_PLAY_ADHAN = "app.sabil.mobile.PLAY_ADHAN";
  static final String ACTION_STOP = "app.sabil.mobile.STOP_ADHAN_SVC";

  private static final String CHANNEL = "sabil-adhan-live";
  private static final int NOTIF_ID = 42;
  private static final String ACTION_VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION";

  private static volatile boolean ringing = false;

  static boolean isRingingNow() {
    return ringing;
  }

  private static final String TAG = "SabilAdhan";
  private MediaPlayer player;
  private PowerManager.WakeLock wakeLock;
  private AudioManager audioManager;
  private AudioFocusRequest focusRequest;
  private final Handler main = new Handler(Looper.getMainLooper());
  private Runnable fadeStep;
  private long startedAtMs = 0L;

  private boolean hardwareReceiverRegistered = false;
  private SensorManager sensorManager;
  private boolean flipListenerRegistered = false;
  private boolean sawNotFaceDown = false;
  private int faceDownHits = 0;

  private final BroadcastReceiver hardwareStopReceiver = new BroadcastReceiver() {
    @Override
    public void onReceive(Context context, Intent intent) {
      if (!ringing) return;
      if (System.currentTimeMillis() - startedAtMs < 500L) return;
      String act = intent == null ? null : intent.getAction();
      if (ACTION_VOLUME_CHANGED.equals(act) || Intent.ACTION_SCREEN_OFF.equals(act)) {
        stopAdhan();
      }
    }
  };

  private final SensorEventListener flipListener = new SensorEventListener() {
    @Override
    public void onSensorChanged(SensorEvent event) {
      if (!ringing || event == null || event.values == null || event.values.length < 3) return;
      float z = event.values[2];
      if (z > -3.0f) {
        sawNotFaceDown = true;
        faceDownHits = 0;
        return;
      }
      if (sawNotFaceDown && z < -7.5f) {
        faceDownHits++;
        if (faceDownHits >= 3) {
          stopAdhan();
        }
      }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}
  };

  @Override
  public void onCreate() {
    super.onCreate();
    createChannel();
    audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
    sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
    if (pm != null) {
      wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sabil:adhan");
      wakeLock.setReferenceCounted(false);
    }
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent == null || ACTION_STOP.equals(intent.getAction())) {
      stopAdhan();
      return START_NOT_STICKY;
    }
    String title = intent.getStringExtra("title");
    String body = intent.getStringExtra("body");
    String sound = intent.getStringExtra("sound");
    String prayer = intent.getStringExtra("prayer");
    String dayKey = intent.getStringExtra("dayKey");
    boolean fadeIn = intent.getBooleanExtra("fadeIn", true);
    boolean volumeStop = intent.getBooleanExtra("volumeButtonStop", true);
    boolean flipStop = intent.getBooleanExtra("flipToSilence", false);

    Notification notif = buildNotification(title, body, dayKey, prayer);
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    } else {
      startForeground(NOTIF_ID, notif);
    }
    playAssetMp3(sound, fadeIn, volumeStop, flipStop);
    return START_NOT_STICKY;
  }

  private void playAssetMp3(String fileName, boolean fadeIn, boolean volumeStop, boolean flipStop) {
    cleanupTransientListeners();
    releasePlayer();
    /*
     * The app sends a voice id (basrawi, khouj, zaubaidi, rais, takbir), not a
     * file name, and the old makkah/madinah/calm recordings are no longer in the
     * APK. Normalise both here: without this every adhan fell back to a file
     * that does not exist and the sound never played when the app was closed.
     */
    if (fileName == null) fileName = "";
    fileName = fileName.trim();
    if (fileName.isEmpty() || "none".equals(fileName) || "silent".equals(fileName)) fileName = "basrawi";
    if (fileName.startsWith("makkah")) fileName = "basrawi";
    else if (fileName.startsWith("madinah")) fileName = "khouj";
    else if (fileName.startsWith("calm")) fileName = "zaubaidi";
    if (fileName.matches("[a-z0-9_-]+")) fileName += ".mp3";
    if (!fileName.matches("[a-z0-9_-]+\\.mp3")) fileName = "basrawi.mp3";
    try {
      final String soundFile = fileName;
      File tmp = new File(getCacheDir(), "adhan_active.mp3");
      InputStream in;
      try {
        in = getAssets().open("www/assets/" + fileName);
      } catch (Exception fallback) {
        in = getAssets().open("adhan/" + fileName);
      }
      FileOutputStream out = new FileOutputStream(tmp);
      byte[] buf = new byte[8192];
      int n;
      while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
      out.flush();
      out.close();
      in.close();

      requestTransientFocus();
      if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire(5 * 60 * 1000L);

      player = new MediaPlayer();
      player.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
      player.setAudioAttributes(new AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build());
      player.setDataSource(tmp.getAbsolutePath());
      player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
        @Override
        public void onCompletion(MediaPlayer mp) {
          stopAdhan();
        }
      });
      player.setOnErrorListener(new MediaPlayer.OnErrorListener() {
        @Override
        public boolean onError(MediaPlayer mp, int what, int extra) {
          Log.e(TAG, "adhan player error what=" + what + " extra=" + extra + " file=" + soundFile);
          stopAdhan();
          return true;
        }
      });
      player.prepare();
      if (fadeIn) {
        player.setVolume(0.06f, 0.06f);
      }
      startedAtMs = System.currentTimeMillis();
      ringing = true;
      player.start();
      Log.i(TAG, "adhan playing file=" + soundFile + " durationMs=" + player.getDuration());

      if (fadeIn) startVolumeFadeIn();
      if (volumeStop) registerHardwareStopListener();
      if (flipStop) registerFlipListener();
    } catch (Exception failed) {
      Log.e(TAG, "adhan playback failed for " + fileName, failed);
      stopAdhan();
    }
  }

  private void startVolumeFadeIn() {
    final long begin = System.currentTimeMillis();
    final long durationMs = 5000L;
    fadeStep = new Runnable() {
      @Override
      public void run() {
        if (!ringing || player == null) return;
        float t = Math.min(1f, (System.currentTimeMillis() - begin) / (float) durationMs);
        float vol = 0.06f + t * 0.94f;
        try {
          player.setVolume(vol, vol);
        } catch (Exception ignored) {}
        if (t < 1f) {
          main.postDelayed(this, 120L);
        }
      }
    };
    main.postDelayed(fadeStep, 120L);
  }

  private void registerHardwareStopListener() {
    if (hardwareReceiverRegistered) return;
    try {
      IntentFilter filter = new IntentFilter();
      filter.addAction(ACTION_VOLUME_CHANGED);
      filter.addAction(Intent.ACTION_SCREEN_OFF);
      if (Build.VERSION.SDK_INT >= 33) {
        registerReceiver(hardwareStopReceiver, filter, Context.RECEIVER_EXPORTED);
      } else {
        registerReceiver(hardwareStopReceiver, filter);
      }
      hardwareReceiverRegistered = true;
    } catch (Exception ignored) {}
  }

  private void registerFlipListener() {
    if (flipListenerRegistered || sensorManager == null) return;
    try {
      Sensor accel = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
      if (accel != null) {
        sawNotFaceDown = false;
        faceDownHits = 0;
        sensorManager.registerListener(flipListener, accel, SensorManager.SENSOR_DELAY_NORMAL);
        flipListenerRegistered = true;
      }
    } catch (Exception ignored) {}
  }

  private void cleanupTransientListeners() {
    if (fadeStep != null) {
      main.removeCallbacks(fadeStep);
      fadeStep = null;
    }
    if (hardwareReceiverRegistered) {
      try { unregisterReceiver(hardwareStopReceiver); } catch (Exception ignored) {}
      hardwareReceiverRegistered = false;
    }
    if (flipListenerRegistered && sensorManager != null) {
      try { sensorManager.unregisterListener(flipListener); } catch (Exception ignored) {}
      flipListenerRegistered = false;
    }
  }

  private Notification buildNotification(String title, String body, String dayKey, String prayer) {
    Intent open = new Intent(this, MainActivity.class);
    open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    open.putExtra("sabilQuery", "tab=salati");
    PendingIntent openPi = PendingIntent.getActivity(
        this, NOTIF_ID, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    Intent stopIntent = new Intent(this, AdhanService.class);
    stopIntent.setAction(ACTION_STOP);
    PendingIntent stopPi = PendingIntent.getService(
        this, NOTIF_ID + 1, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        ? new Notification.Builder(this, CHANNEL)
        : new Notification.Builder(this);

    builder.setContentTitle(title == null || title.isEmpty() ? "الأذان الآن" : title)
        .setContentText(body == null ? "" : body)
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setContentIntent(openPi)
        .setDeleteIntent(stopPi)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .addAction(new Notification.Action.Builder(
            android.R.drawable.ic_media_pause, "إيقاف الأذان", stopPi).build());

    if (prayer != null && !prayer.isEmpty()) {
      Intent mark = new Intent(this, AdhanReceiver.class);
      mark.setAction(AdhanReceiver.ACTION_MARK_PRAYED);
      mark.putExtra("dayKey", dayKey == null ? "" : dayKey);
      mark.putExtra("prayer", prayer);
      mark.putExtra("notifId", NOTIF_ID);
      PendingIntent markPi = PendingIntent.getBroadcast(
          this, NOTIF_ID + 2, mark, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      builder.addAction(new Notification.Action.Builder(
          android.R.drawable.checkbox_on_background, "تمت الصلاة ✓", markPi).build());
    }

    return builder.build();
  }

  private void createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (nm == null) return;
    NotificationChannel ch = new NotificationChannel(CHANNEL, "الأذان المباشر", NotificationManager.IMPORTANCE_HIGH);
    ch.setDescription("تشغيل صوت الأذان في مواعيد الصلوات");
    ch.setSound(null, null);
    ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    nm.createNotificationChannel(ch);
  }

  private void requestTransientFocus() {
    if (audioManager == null) return;
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
        focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(attrs)
            .build();
        audioManager.requestAudioFocus(focusRequest);
      } else {
        audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
      }
    } catch (Exception ignored) {}
  }

  private void abandonFocus() {
    if (audioManager == null) return;
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
        audioManager.abandonAudioFocusRequest(focusRequest);
      }
    } catch (Exception ignored) {}
  }

  private void releasePlayer() {
    if (player != null) {
      try { player.stop(); } catch (Exception ignored) {}
      try {
        player.reset();
        player.release();
      } catch (Exception ignored) {}
      player = null;
    }
  }

  private void stopAdhan() {
    Log.i(TAG, "adhan stopped after " + (startedAtMs > 0 ? (System.currentTimeMillis() - startedAtMs) : 0) + "ms");
    ringing = false;
    cleanupTransientListeners();
    releasePlayer();
    abandonFocus();
    if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
    stopForeground(true);
    stopSelf();
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public void onDestroy() {
    ringing = false;
    cleanupTransientListeners();
    releasePlayer();
    abandonFocus();
    if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
    super.onDestroy();
  }
}
