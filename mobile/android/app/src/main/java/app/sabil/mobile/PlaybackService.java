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
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Background audio playback owned by a foreground Service.
 *
 * - Keeps playing with screen off and app backgrounded (WakeLock + Foreground Service).
 * - Uses Notification.MediaStyle linked to MediaSession so the lock screen displays
 *   sura + reciter and Play/Pause/Prev/Next actions work.
 * - Handles AudioFocus + ACTION_AUDIO_BECOMING_NOISY (pauses on calls/headphone unplug).
 * - Reports live MediaPlayer position, queueToken, and Arabic errors in Snapshot.
 * - Persists queue, index, and position periodically, on pause, on task removal, and on
 *   destroy so position survives the app being killed.
 */
public class PlaybackService extends Service {

  static final String ACTION_PLAY = "app.sabil.mobile.PLAY";
  static final String ACTION_TOGGLE = "app.sabil.mobile.TOGGLE";
  static final String ACTION_NEXT = "app.sabil.mobile.NEXT";
  static final String ACTION_PREVIOUS = "app.sabil.mobile.PREVIOUS";
  static final String ACTION_SEEK = "app.sabil.mobile.SEEK";
  static final String ACTION_SPEED = "app.sabil.mobile.SPEED";
  static final String ACTION_VOLUME = "app.sabil.mobile.VOLUME";
  static final String ACTION_STOP = "app.sabil.mobile.STOP";
  static final String ACTION_WEB_STATE = "app.sabil.mobile.WEB_STATE";
  static final String ACTION_WEB_STOP = "app.sabil.mobile.WEB_STOP";

  private static final String CHANNEL = "sabil-playback";
  private static final int NOTIFICATION_ID = 41;
  private static final long PREPARE_TIMEOUT_MS = 15000L;
  private static volatile PlaybackService activeInstance = null;

  static final class Snapshot {
    static volatile String title = "";
    static volatile String subtitle = "";
    static volatile boolean playing = false;
    static volatile long positionMs = 0;
    static volatile long durationMs = 0;
    static volatile float speed = 1f;
    static volatile float volume = 1f;
    static volatile int index = 0;
    static volatile int size = 0;
    static volatile long queueToken = 0;
    static volatile String error = "";

    static String toJson() {
      PlaybackService svc = activeInstance;
      long livePos = svc != null ? svc.livePositionMs() : positionMs;
      try {
        JSONObject json = new JSONObject();
        json.put("title", title);
        json.put("subtitle", subtitle);
        json.put("playing", playing);
        json.put("position", livePos);
        json.put("duration", durationMs);
        json.put("speed", speed);
        json.put("volume", volume);
        json.put("index", index);
        json.put("size", size);
        json.put("token", queueToken);
        json.put("error", error);
        return json.toString();
      } catch (Exception failed) {
        return "{}";
      }
    }
  }

  private MediaPlayer player;
  private volatile boolean prepared = false;
  private volatile boolean webBridgeActive = false;
  private MediaSession session;
  private PowerManager.WakeLock wakeLock;
  private AudioManager audioManager;
  private AudioFocusRequest focusRequest;
  private final Handler handler = new Handler(Looper.getMainLooper());
  private final List<String> urls = new ArrayList<>();
  private final List<String> titles = new ArrayList<>();
  private final List<String> subtitles = new ArrayList<>();
  private final List<String> userAgents = new ArrayList<>();
  private String rawQueueJson = "[]";
  private long pendingStartMs = 0;
  private long lastPersistedAt = 0;
  private boolean noisyRegistered = false;

  private final Runnable prepareWatchdog = new Runnable() {
    @Override
    public void run() {
      if (!prepared && player != null) {
        releasePlayer();
        Snapshot.playing = false;
        Snapshot.error = "تعذر تشغيل الصوت المباشر سريعاً — جاري التبديل.";
        keepAwake(false);
        updateNotification();
      }
    }
  };

  private final Runnable positionTicker = new Runnable() {
    @Override
    public void run() {
      if (player != null && prepared) {
        try {
          long pos = player.getCurrentPosition();
          Snapshot.positionMs = pos;
          long now = System.currentTimeMillis();
          if (Snapshot.playing && now - lastPersistedAt >= 5000) {
            lastPersistedAt = now;
            persistPosition();
            publishSession();
          }
        } catch (Exception ignored) {}
      }
      if (Snapshot.playing) {
        handler.postDelayed(this, 500);
      }
    }
  };

  private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
    @Override
    public void onReceive(Context context, Intent intent) {
      if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
        toggle(false);
      }
    }
  };

  private final AudioManager.OnAudioFocusChangeListener focusListener = new AudioManager.OnAudioFocusChangeListener() {
    @Override
    public void onAudioFocusChange(int focusChange) {
      // WebView manages its own Android AudioFocus for official YouTube embeds;
      // never let PlaybackService's focus listener pause WebView in a duel!
      if (webBridgeActive) return;
      if (focusChange == AudioManager.AUDIOFOCUS_LOSS || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
        toggle(false);
      } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
        if (player != null && prepared) {
          float ducked = Snapshot.volume * 0.25f;
          try { player.setVolume(ducked, ducked); } catch (Exception ignored) {}
        }
      } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
        if (player != null && prepared) {
          float v = Snapshot.volume;
          try { player.setVolume(v, v); } catch (Exception ignored) {}
        }
      }
    }
  };

  long livePositionMs() {
    MediaPlayer mp = player;
    if (mp != null && prepared) {
      try {
        long p = mp.getCurrentPosition();
        Snapshot.positionMs = p;
        return p;
      } catch (Exception ignored) {}
    }
    return Snapshot.positionMs;
  }

  @Override
  public void onCreate() {
    super.onCreate();
    activeInstance = this;
    createChannel();
    audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

    session = new MediaSession(this, "SabilPlayback");
    session.setCallback(new MediaSession.Callback() {
      @Override public void onPlay() { toggle(true); }
      @Override public void onPause() { toggle(false); }
      @Override public void onSkipToNext() { step(1); }
      @Override public void onSkipToPrevious() { step(-1); }
      @Override public void onSeekTo(long position) { seekTo(position); }
      @Override public void onStop() { stopEverything(); }
    });
    session.setActive(true);

    PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
    if (power != null) {
      wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sabil:playback");
      wakeLock.setReferenceCounted(false);
    }

    try {
      registerReceiver(noisyReceiver, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
      noisyRegistered = true;
    } catch (Exception ignored) {}
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent != null && intent.getAction() != null) {
      String action = intent.getAction();
      if (ACTION_PLAY.equals(action)) {
        long token = intent.getLongExtra("token", System.currentTimeMillis());
        long startPos = intent.getLongExtra("startPositionMs", 0);
        loadQueue(intent.getStringExtra("queue"), intent.getIntExtra("index", 0), token, startPos);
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
      } else if (ACTION_VOLUME.equals(action)) {
        setVolume(intent.getFloatExtra("volume", 1f));
      } else if (ACTION_WEB_STATE.equals(action)) {
        handleWebState(intent);
      } else if (ACTION_WEB_STOP.equals(action)) {
        if (webBridgeActive) {
          webBridgeActive = false;
          Snapshot.playing = false;
          abandonFocus();
          keepAwake(false);
          if (session != null) session.setActive(false);
          stopForeground(true);
          stopSelf();
          return START_NOT_STICKY;
        }
      } else if (ACTION_STOP.equals(action)) {
        stopEverything();
        return START_NOT_STICKY;
      }
    }
    return START_STICKY;
  }

  private void handleWebState(Intent intent) {
    if (!webBridgeActive) {
      handler.removeCallbacks(positionTicker);
      releasePlayer();
      // Release any previous native AudioFocus so WebView owns AudioFocus without contention!
      abandonFocus();
    }
    webBridgeActive = true;
    boolean playing = intent.getBooleanExtra("playing", false);
    String t = intent.getStringExtra("title");
    String s = intent.getStringExtra("subtitle");
    Snapshot.title = t != null ? t : "";
    Snapshot.subtitle = s != null ? s : "";
    Snapshot.playing = playing;
    Snapshot.positionMs = Math.max(0L, intent.getLongExtra("positionMs", 0L));
    Snapshot.durationMs = Math.max(0L, intent.getLongExtra("durationMs", 0L));
    Snapshot.speed = intent.getFloatExtra("speed", 1f);
    Snapshot.error = "";
    if (session != null) session.setActive(true);
    // Do NOT call requestFocus() here — Chromium WebView holds AudioFocus natively for the embed!
    keepAwake(playing);
    updateNotification();
  }

  private void loadQueue(String queueJson, int at, long token, long startPositionMs) {
    if (queueJson == null) return;
    webBridgeActive = false;
    try {
      JSONArray items = new JSONArray(queueJson);
      urls.clear();
      titles.clear();
      subtitles.clear();
      userAgents.clear();
      for (int i = 0; i < items.length(); i++) {
        JSONObject item = items.getJSONObject(i);
        urls.add(item.optString("url", ""));
        titles.add(item.optString("title", ""));
        subtitles.add(item.optString("subtitle", ""));
        userAgents.add(item.optString("ua", ""));
      }
      rawQueueJson = queueJson;
      Snapshot.queueToken = token;
      Snapshot.size = urls.size();
      Snapshot.error = "";
      pendingStartMs = Math.max(0, startPositionMs);
      playAt(at);
    } catch (Exception failed) {
      Snapshot.error = "مش عارف يقرا قائمة التشغيل.";
      updateNotification();
    }
  }

  private void playAt(int at) {
    if (urls.isEmpty()) return;
    int index = Math.max(0, Math.min(at, urls.size() - 1));
    Snapshot.index = index;
    Snapshot.title = titles.get(index);
    Snapshot.subtitle = subtitles.get(index);
    Snapshot.positionMs = pendingStartMs;
    Snapshot.durationMs = 0;
    Snapshot.error = "";

    handler.removeCallbacks(positionTicker);
    releasePlayer();
    updateNotification();

    final String source = urls.get(index);
    if (source == null || source.isEmpty()) {
      Snapshot.playing = false;
      Snapshot.error = "مفيش رابط صوت متاح للملف ده.";
      updateNotification();
      return;
    }

    final int targetIndex = index;
    final long targetToken = Snapshot.queueToken;
    // Radiojar HTTPS endpoints return a 302 to an HTTP audio edge node; many Android OEM
    // MediaPlayer builds reject cross-scheme HTTPS->HTTP redirects, so resolve it cleanly first!
    if (source.startsWith("https://") && source.contains("radiojar.com")) {
      new Thread(new Runnable() {
        @Override
        public void run() {
          final String resolved = resolveRedirectOnce(source);
          handler.post(new Runnable() {
            @Override
            public void run() {
              if (Snapshot.queueToken != targetToken || Snapshot.index != targetIndex) return;
              startMediaPlayerSource(resolved, targetIndex);
            }
          });
        }
      }, "sabil-radio-resolve").start();
      return;
    }

    startMediaPlayerSource(source, targetIndex);
  }

  private static String resolveRedirectOnce(String url) {
    HttpURLConnection conn = null;
    try {
      conn = (HttpURLConnection) new URL(url).openConnection();
      conn.setInstanceFollowRedirects(false);
      conn.setConnectTimeout(6000);
      conn.setReadTimeout(6000);
      conn.setRequestProperty("User-Agent", "Mozilla/5.0");
      int code = conn.getResponseCode();
      if (code >= 300 && code < 400) {
        String loc = conn.getHeaderField("Location");
        if (loc != null && !loc.isEmpty()) return loc;
      }
    } catch (Exception ignored) {
    } finally {
      if (conn != null) conn.disconnect();
    }
    return url;
  }

  private void startMediaPlayerSource(String source, int index) {
    try {
      requestFocus();
      player = new MediaPlayer();
      player.setAudioAttributes(new AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build());
      String ua = (index < userAgents.size()) ? userAgents.get(index) : "";
      boolean isHttp = source.startsWith("https://") || source.startsWith("http://");
      if (ua != null && !ua.isEmpty() && isHttp) {
        Map<String, String> headers = new HashMap<>();
        headers.put("User-Agent", ua);
        player.setDataSource(this, Uri.parse(source), headers);
      } else {
        player.setDataSource(source);
      }
      player.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
        @Override
        public void onPrepared(MediaPlayer mp) {
          handler.removeCallbacks(prepareWatchdog);
          prepared = true;
          Snapshot.durationMs = Math.max(0, mp.getDuration());
          Snapshot.error = "";
          if (pendingStartMs > 2000 && (Snapshot.durationMs == 0 || pendingStartMs < Snapshot.durationMs - 3000)) {
            try { mp.seekTo((int) pendingStartMs); } catch (Exception ignored) {}
            Snapshot.positionMs = pendingStartMs;
          }
          pendingStartMs = 0;
          try {
            float v = Snapshot.volume;
            mp.setVolume(v, v);
            if (Snapshot.speed != 1f) {
              mp.setPlaybackParams(mp.getPlaybackParams().setSpeed(Snapshot.speed));
            }
          } catch (Exception ignored) {}
          mp.start();
          Snapshot.playing = true;
          keepAwake(true);
          updateNotification();
          persistPosition();
          handler.removeCallbacks(positionTicker);
          handler.postDelayed(positionTicker, 500);
        }
      });
      player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
        @Override
        public void onCompletion(MediaPlayer mp) {
          handler.removeCallbacks(positionTicker);
          pendingStartMs = 0;
          if (Snapshot.index + 1 < urls.size()) {
            playAt(Snapshot.index + 1);
          } else {
            Snapshot.playing = false;
            Snapshot.positionMs = 0;
            keepAwake(false);
            persistPosition();
            updateNotification();
          }
        }
      });
      player.setOnErrorListener(new MediaPlayer.OnErrorListener() {
        @Override
        public boolean onError(MediaPlayer mp, int what, int extra) {
          handler.removeCallbacks(prepareWatchdog);
          prepared = false;
          Snapshot.playing = false;
          Snapshot.error = "التلاوة مش راضية تشتغل دلوقتي. اتأكد من النت أو نزّلها عشان تشتغل أوفلاين.";
          handler.removeCallbacks(positionTicker);
          keepAwake(false);
          updateNotification();
          return true;
        }
      });
      player.prepareAsync();
      handler.removeCallbacks(prepareWatchdog);
      handler.postDelayed(prepareWatchdog, PREPARE_TIMEOUT_MS);
    } catch (Exception failed) {
      handler.removeCallbacks(prepareWatchdog);
      prepared = false;
      Snapshot.playing = false;
      Snapshot.error = "مش عارف يشغّل الملف الصوتي ده. جرّب تاني.";
      updateNotification();
    }
  }

  private void requestFocus() {
    if (audioManager == null) return;
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
        focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attrs)
            .setOnAudioFocusChangeListener(focusListener)
            .build();
        audioManager.requestAudioFocus(focusRequest);
      } else {
        audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
      }
    } catch (Exception ignored) {}
  }

  private void abandonFocus() {
    if (audioManager == null) return;
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
        audioManager.abandonAudioFocusRequest(focusRequest);
      } else {
        audioManager.abandonAudioFocus(focusListener);
      }
    } catch (Exception ignored) {}
  }

  private void toggle(boolean play) {
    if (webBridgeActive) {
      Snapshot.playing = play;
      keepAwake(play);
      MainActivity.dispatchWebMediaCommand(play ? "play" : "pause", 0L);
      updateNotification();
      return;
    }
    if (player == null || !prepared) return;
    try {
      if (play && !player.isPlaying()) {
        requestFocus();
        player.start();
        Snapshot.playing = true;
        keepAwake(true);
        handler.removeCallbacks(positionTicker);
        handler.postDelayed(positionTicker, 500);
      } else if (!play && player.isPlaying()) {
        player.pause();
        Snapshot.playing = false;
        Snapshot.positionMs = player.getCurrentPosition();
        handler.removeCallbacks(positionTicker);
        keepAwake(false);
        persistPosition();
      }
      updateNotification();
    } catch (Exception ignored) {}
  }

  private void step(int by) {
    if (webBridgeActive) {
      MainActivity.dispatchWebMediaCommand(by > 0 ? "next" : "prev", 0L);
      return;
    }
    int next = Snapshot.index + by;
    if (next >= 0 && next < urls.size()) {
      pendingStartMs = 0;
      playAt(next);
    }
  }

  private void seekTo(long positionMs) {
    if (webBridgeActive) {
      long clamped = Math.max(0, Snapshot.durationMs > 0 ? Math.min(positionMs, Snapshot.durationMs) : positionMs);
      Snapshot.positionMs = clamped;
      MainActivity.dispatchWebMediaCommand("seek", clamped);
      updateNotification();
      return;
    }
    if (player == null || !prepared) return;
    try {
      long clamped = Math.max(0, Snapshot.durationMs > 0 ? Math.min(positionMs, Snapshot.durationMs) : positionMs);
      player.seekTo((int) clamped);
      Snapshot.positionMs = clamped;
      persistPosition();
      updateNotification();
    } catch (Exception ignored) {}
  }

  private void setSpeed(float speed) {
    Snapshot.speed = speed;
    if (player == null || !prepared) return;
    try {
      boolean wasPlaying = player.isPlaying();
      player.setPlaybackParams(player.getPlaybackParams().setSpeed(speed));
      if (!wasPlaying && player.isPlaying()) player.pause();
      publishSession();
    } catch (Exception ignored) {}
  }

  private void setVolume(float vol) {
    float clamped = Math.max(0f, Math.min(1f, vol));
    Snapshot.volume = clamped;
    if (player == null || !prepared) return;
    try {
      player.setVolume(clamped, clamped);
    } catch (Exception ignored) {}
  }

  /** Persist exact position + queue so resuming after the app is killed works cleanly. */
  private void persistPosition() {
    try {
      long pos = livePositionMs();
      String currentUrl = (Snapshot.index >= 0 && Snapshot.index < urls.size()) ? urls.get(Snapshot.index) : "";
      JSONObject saved = new JSONObject();
      saved.put("positionMs", pos);
      saved.put("durationMs", Snapshot.durationMs);
      saved.put("index", Snapshot.index);
      saved.put("title", Snapshot.title);
      saved.put("subtitle", Snapshot.subtitle);
      saved.put("url", currentUrl);
      saved.put("queue", rawQueueJson);
      saved.put("updatedAt", System.currentTimeMillis());

      SharedPreferences prefs = getSharedPreferences("sabil", MODE_PRIVATE);
      prefs.edit()
          .putLong("playback.position", pos)
          .putInt("playback.index", Snapshot.index)
          .putString("playback.title", Snapshot.title)
          .putString("playback.saved", saved.toString())
          .apply();
    } catch (Exception ignored) {}
  }

  static String readSavedState(Context context) {
    try {
      return context.getSharedPreferences("sabil", MODE_PRIVATE).getString("playback.saved", "");
    } catch (Exception ignored) {
      return "";
    }
  }

  private void keepAwake(boolean on) {
    if (wakeLock == null) return;
    if (on && !wakeLock.isHeld()) wakeLock.acquire(60 * 60 * 1000L);
    if (!on && wakeLock.isHeld()) wakeLock.release();
  }

  private void stopEverything() {
    handler.removeCallbacks(positionTicker);
    if (webBridgeActive) {
      webBridgeActive = false;
      MainActivity.dispatchWebMediaCommand("stop", 0L);
    } else {
      persistPosition();
    }
    releasePlayer();
    abandonFocus();
    Snapshot.playing = false;
    keepAwake(false);
    if (session != null) session.setActive(false);
    stopForeground(true);
    stopSelf();
  }

  private void releasePlayer() {
    handler.removeCallbacks(prepareWatchdog);
    prepared = false;
    if (player != null) {
      try {
        player.reset();
        player.release();
      } catch (Exception ignored) {}
      player = null;
    }
  }

  private void createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (manager == null) return;
    NotificationChannel channel = new NotificationChannel(CHANNEL, "التشغيل", NotificationManager.IMPORTANCE_LOW);
    channel.setDescription("التلاوة اللي بتشتغل في الخلفية");
    channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    manager.createNotificationChannel(channel);
  }

  private void updateNotification() {
    long pos = livePositionMs();
    Snapshot.positionMs = pos;

    Intent open = new Intent(this, MainActivity.class);
    open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    PendingIntent content = PendingIntent.getActivity(
        this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        ? new Notification.Builder(this, CHANNEL)
        : new Notification.Builder(this);

    builder.setContentTitle(Snapshot.title.isEmpty() ? "سبيل" : Snapshot.title)
        .setContentText(Snapshot.subtitle)
        .setSmallIcon(Snapshot.playing ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause)
        .setContentIntent(content)
        .setOngoing(Snapshot.playing)
        .setOnlyAlertOnce(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC);

    builder.addAction(new Notification.Action.Builder(
        android.R.drawable.ic_media_previous, "اللي قبله", command(ACTION_PREVIOUS)).build());
    builder.addAction(new Notification.Action.Builder(
        Snapshot.playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
        Snapshot.playing ? "إيقاف مؤقت" : "تشغيل",
        command(ACTION_TOGGLE)).build());
    builder.addAction(new Notification.Action.Builder(
        android.R.drawable.ic_media_next, "اللي بعده", command(ACTION_NEXT)).build());

    if (session != null) {
      Notification.MediaStyle style = new Notification.MediaStyle()
          .setMediaSession(session.getSessionToken())
          .setShowActionsInCompactView(0, 1, 2);
      builder.setStyle(style);
    }

    startForeground(NOTIFICATION_ID, builder.build());
    publishSession();
  }

  private PendingIntent command(String action) {
    Intent intent = new Intent(this, PlaybackService.class);
    intent.setAction(action);
    return PendingIntent.getService(
        this, action.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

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
  public void onTaskRemoved(Intent rootIntent) {
    persistPosition();
    super.onTaskRemoved(rootIntent);
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public void onDestroy() {
    handler.removeCallbacks(positionTicker);
    persistPosition();
    releasePlayer();
    abandonFocus();
    keepAwake(false);
    if (noisyRegistered) {
      try { unregisterReceiver(noisyReceiver); } catch (Exception ignored) {}
      noisyRegistered = false;
    }
    if (session != null) {
      session.release();
      session = null;
    }
    if (activeInstance == this) activeInstance = null;
    super.onDestroy();
  }
}
