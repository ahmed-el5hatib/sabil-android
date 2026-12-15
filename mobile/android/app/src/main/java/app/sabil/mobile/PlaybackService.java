package app.sabil.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Playback, owned by the app rather than by the WebView.
 *
 * A MediaPlayer in a foreground service: the audio keeps playing when the phone
 * is locked or the app is left, the notification carries the transport, and the
 * position survives the activity being destroyed. The WebView only draws and
 * sends commands; this service is the one source of truth.
 */
public class PlaybackService extends Service {

  static final String ACTION_PLAY = "app.sabil.mobile.PLAY";
  static final String ACTION_TOGGLE = "app.sabil.mobile.TOGGLE";
  static final String ACTION_NEXT = "app.sabil.mobile.NEXT";
  static final String ACTION_PREVIOUS = "app.sabil.mobile.PREVIOUS";
  static final String ACTION_SEEK = "app.sabil.mobile.SEEK";
  static final String ACTION_SPEED = "app.sabil.mobile.SPEED";
  static final String ACTION_STOP = "app.sabil.mobile.STOP";

  private static final String CHANNEL = "sabil-playback";
  private static final int NOTIFICATION_ID = 41;

  /** What the UI reads. Written here, never in the page. */
  static final class Snapshot {
    static volatile String title = "";
    static volatile String subtitle = "";
    static volatile boolean playing = false;
    static volatile long positionMs = 0;
    static volatile long durationMs = 0;
    static volatile float speed = 1f;
    static volatile int index = 0;
    static volatile int size = 0;

    static String toJson() {
      try {
        JSONObject json = new JSONObject();
        json.put("title", title);
        json.put("subtitle", subtitle);
        json.put("playing", playing);
        json.put("position", positionMs);
        json.put("duration", durationMs);
        json.put("speed", speed);
        json.put("index", index);
        json.put("size", size);
        return json.toString();
      } catch (Exception failed) {
        return "{}";
      }
    }
  }

  private MediaPlayer player;
  private MediaSession session;
  private PowerManager.WakeLock wakeLock;
  private final List<String> urls = new ArrayList<>();
  private final List<String> titles = new ArrayList<>();
  private final List<String> subtitles = new ArrayList<>();

  @Override
  public void onCreate() {
    super.onCreate();
    createChannel();
    session = new MediaSession(this, "SabilPlayback");
    session.setCallback(new MediaSession.Callback() {
      @Override
      public void onPlay() {
        toggle(true);
      }

      @Override
      public void onPause() {
        toggle(false);
      }

      @Override
      public void onSkipToNext() {
        step(1);
      }

      @Override
      public void onSkipToPrevious() {
        step(-1);
      }

      @Override
      public void onSeekTo(long position) {
        seekTo(position);
      }

      @Override
      public void onStop() {
        stopEverything();
      }
    });
    session.setActive(true);

    PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
    if (power != null) {
      wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sabil:playback");
      wakeLock.setReferenceCounted(false);
    }
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent != null && intent.getAction() != null) {
      String action = intent.getAction();
      if (ACTION_PLAY.equals(action)) {
        loadQueue(intent.getStringExtra("queue"), intent.getIntExtra("index", 0));
      } else if (ACTION_TOGGLE.equals(action)) {
        toggle(!Snapshot.playing);
      } else if (ACTION_NEXT.equals(action)) {
        step(1);
      } else if (ACTION_PREVIOUS.equals(action)) {
        step(-1);
      } else if (ACTION_SEEK.equals(action)) {
        seekTo(intent.getLongExtra("position", 0));
      } else if (ACTION_SPEED.equals(action)) {
        setSpeed(intent.getFloatExtra("speed", 1f));
      } else if (ACTION_STOP.equals(action)) {
        stopEverything();
        return START_NOT_STICKY;
      }
    }
    return START_STICKY;
  }

  /** The queue arrives as JSON: [{url,title,subtitle}, …] and an index into it. */
  private void loadQueue(String queueJson, int at) {
    if (queueJson == null) return;
    try {
      JSONArray items = new JSONArray(queueJson);
      urls.clear();
      titles.clear();
      subtitles.clear();
      for (int i = 0; i < items.length(); i++) {
        JSONObject item = items.getJSONObject(i);
        urls.add(item.optString("url", ""));
        titles.add(item.optString("title", ""));
        subtitles.add(item.optString("subtitle", ""));
      }
      Snapshot.size = urls.size();
      playAt(at);
    } catch (Exception failed) {
      Snapshot.title = "مش عارف يقرا القائمة";
    }
  }

  private void playAt(int at) {
    if (urls.isEmpty()) return;
    int index = Math.max(0, Math.min(at, urls.size() - 1));
    Snapshot.index = index;
    Snapshot.title = titles.get(index);
    Snapshot.subtitle = subtitles.get(index);
    Snapshot.positionMs = 0;
    Snapshot.durationMs = 0;

    releasePlayer();
    try {
      player = new MediaPlayer();
      player.setAudioAttributes(new AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build());
      player.setDataSource(urls.get(index));
      player.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
        @Override
        public void onPrepared(MediaPlayer mp) {
          Snapshot.durationMs = mp.getDuration();
          mp.setPlaybackParams(mp.getPlaybackParams().setSpeed(Snapshot.speed));
          mp.start();
          Snapshot.playing = true;
          updateNotification();
          keepAwake(true);
        }
      });
      player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
        @Override
        public void onCompletion(MediaPlayer mp) {
          if (Snapshot.index + 1 < urls.size()) {
            playAt(Snapshot.index + 1);
          } else {
            Snapshot.playing = false;
            updateNotification();
            keepAwake(false);
          }
        }
      });
      player.setOnErrorListener(new MediaPlayer.OnErrorListener() {
        @Override
        public boolean onError(MediaPlayer mp, int what, int extra) {
          Snapshot.playing = false;
          Snapshot.title = Snapshot.title.isEmpty() ? "التلاوة مش بتشتغل" : Snapshot.title;
          updateNotification();
          keepAwake(false);
          return true;
        }
      });
      player.prepareAsync();
      updateNotification();
    } catch (Exception failed) {
      Snapshot.playing = false;
      Snapshot.title = "مش عارف يشغّل التلاوة دي";
      updateNotification();
    }
  }

  private void toggle(boolean play) {
    if (player == null) return;
    try {
      if (play && !player.isPlaying()) {
        player.start();
        Snapshot.playing = true;
        keepAwake(true);
      } else if (!play && player.isPlaying()) {
        player.pause();
        Snapshot.playing = false;
        keepAwake(false);
        persistPosition();
      }
      updateNotification();
    } catch (Exception ignored) {
      // a player that refuses to change state is not worth crashing over
    }
  }

  private void step(int by) {
    int next = Snapshot.index + by;
    if (next >= 0 && next < urls.size()) playAt(next);
  }

  private void seekTo(long positionMs) {
    if (player == null) return;
    try {
      player.seekTo((int) Math.max(0, positionMs));
      Snapshot.positionMs = positionMs;
      updateNotification();
    } catch (Exception ignored) {
      // seeking before preparation fails; the UI will show the truth on the next poll
    }
  }

  private void setSpeed(float speed) {
    Snapshot.speed = speed;
    if (player == null) return;
    try {
      player.setPlaybackParams(player.getPlaybackParams().setSpeed(speed));
    } catch (Exception ignored) {
      // some decoders refuse unusual rates; the audio keeps playing at the old one
    }
  }

  /** Where he stopped, so a killed app comes back to the same place. */
  private void persistPosition() {
    try {
      getSharedPreferences("sabil", MODE_PRIVATE).edit()
          .putLong("playback.position", player == null ? 0 : player.getCurrentPosition())
          .putInt("playback.index", Snapshot.index)
          .putString("playback.title", Snapshot.title)
          .apply();
    } catch (Exception ignored) {
      // remembering a position is a convenience, not a requirement
    }
  }

  private void keepAwake(boolean on) {
    if (wakeLock == null) return;
    if (on && !wakeLock.isHeld()) wakeLock.acquire(60 * 60 * 1000L);
    if (!on && wakeLock.isHeld()) wakeLock.release();
  }

  private void stopEverything() {
    persistPosition();
    releasePlayer();
    Snapshot.playing = false;
    keepAwake(false);
    if (session != null) session.setActive(false);
    stopForeground(true);
    stopSelf();
  }

  private void releasePlayer() {
    if (player != null) {
      try {
        player.reset();
        player.release();
      } catch (Exception ignored) {
        // releasing twice is not a problem
      }
      player = null;
    }
  }

  private void createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (manager == null) return;
    NotificationChannel channel = new NotificationChannel(
        CHANNEL, "التشغيل", NotificationManager.IMPORTANCE_LOW);
    channel.setDescription("التلاوة اللي بتشتغل في الخلفية");
    manager.createNotificationChannel(channel);
  }

  private void updateNotification() {
    if (player != null) {
      try {
        Snapshot.positionMs = player.getCurrentPosition();
      } catch (Exception ignored) {
        // not prepared yet
      }
    }

    Intent open = new Intent(this, MainActivity.class);
    PendingIntent content = PendingIntent.getActivity(
        this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        ? new Notification.Builder(this, CHANNEL)
        : new Notification.Builder(this);
    builder.setContentTitle(Snapshot.title.isEmpty() ? "سبيل" : Snapshot.title)
        .setContentText(Snapshot.subtitle)
        .setSmallIcon(android.R.drawable.ic_media_play)
        .setContentIntent(content)
        .setOngoing(Snapshot.playing)
        .setOnlyAlertOnce(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC);

    builder.addAction(new Notification.Action.Builder(
        null, Snapshot.playing ? "إيقاف مؤقت" : "تشغيل", command(ACTION_TOGGLE)).build());
    builder.addAction(new Notification.Action.Builder(null, "اللي قبله", command(ACTION_PREVIOUS)).build());
    builder.addAction(new Notification.Action.Builder(null, "اللي بعده", command(ACTION_NEXT)).build());

    startForeground(NOTIFICATION_ID, builder.build());
    publishSession();
  }

  private PendingIntent command(String action) {
    Intent intent = new Intent(this, PlaybackService.class);
    intent.setAction(action);
    return PendingIntent.getService(
        this, action.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  /** So the lock screen shows the sura and the controls. */
  private void publishSession() {
    if (session == null) return;
    MediaMetadata metadata = new MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_TITLE, Snapshot.title)
        .putString(MediaMetadata.METADATA_KEY_ARTIST, Snapshot.subtitle)
        .putLong(MediaMetadata.METADATA_KEY_DURATION, Snapshot.durationMs)
        .build();
    session.setMetadata(metadata);
    PlaybackState state = new PlaybackState.Builder()
        .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO
            | PlaybackState.ACTION_STOP)
        .setState(Snapshot.playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
            Snapshot.positionMs, Snapshot.speed)
        .build();
    session.setPlaybackState(state);
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public void onDestroy() {
    releasePlayer();
    keepAwake(false);
    if (session != null) {
      session.release();
      session = null;
    }
    super.onDestroy();
  }
}
