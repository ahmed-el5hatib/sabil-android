package app.sabil.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

/**
 * Short-lived foreground service that plays the bundled offline Adhan MP3 even
 * when the phone screen is locked or the app is closed, then exits cleanly on
 * completion or when the user taps "إيقاف الأذان" / "تمت الصلاة ✓".
 */
public class AdhanService extends Service {

  static final String ACTION_PLAY_ADHAN = "app.sabil.mobile.PLAY_ADHAN";
  static final String ACTION_STOP = "app.sabil.mobile.STOP_ADHAN_SVC";

  private static final String CHANNEL = "sabil-adhan-live";
  private static final int NOTIF_ID = 42;

  private MediaPlayer player;
  private PowerManager.WakeLock wakeLock;
  private AudioManager audioManager;
  private AudioFocusRequest focusRequest;

  @Override
  public void onCreate() {
    super.onCreate();
    createChannel();
    audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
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

    startForeground(NOTIF_ID, buildNotification(title, body, dayKey, prayer));
    playAssetMp3(sound);
    return START_NOT_STICKY;
  }

  private void playAssetMp3(String fileName) {
    releasePlayer();
    if (fileName == null || fileName.isEmpty() || !fileName.matches("[a-z0-9_-]+\\.mp3")) {
      fileName = "makkah.mp3";
    }
    try {
      // Copy bundled APK asset (output by Vite into assets/www/assets/) to cache in ~3ms
      // so MediaPlayer plays it cleanly on every Android API level with zero APK duplication!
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
          stopAdhan();
          return true;
        }
      });
      player.prepare();
      player.start();
    } catch (Exception ignored) {
      stopAdhan();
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
        .setOngoing(true)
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
    ch.setSound(null, null); // MediaPlayer plays the bundled offline Adhan MP3 directly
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
      try {
        player.stop();
      } catch (Exception ignored) {}
      try {
        player.reset();
        player.release();
      } catch (Exception ignored) {}
      player = null;
    }
  }

  private void stopAdhan() {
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
    releasePlayer();
    abandonFocus();
    if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
    super.onDestroy();
  }
}
