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
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.net.wifi.WifiManager;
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
 * Broadcast-grade foreground audio playback Service.
 *
 * - Keeps playing reliably with screen off and app backgrounded using WakeLock,
 *   WifiLock (WIFI_MODE_FULL_LOW_LATENCY / HIGH_PERF), MediaPlayer.setWakeMode,
 *   and strict Android 14+ FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK lifecycle.
 * - Auto-reconnects live Quran radio streams (Radiojar / Qurango) with fresh
 *   redirect token resolution on transient network blips, EOF, or silent buffer stalls.
 * - Auto-resumes non-live HTTP streams (mp3quran.net, archive.org, RSS podcasts)
 *   from the exact last position after brief network drops.
 * - Properly resumes after AUDIOFOCUS_LOSS_TRANSIENT (notifications / short cues)
 *   and pauses cleanly on permanent loss or headphone unplug (ACTION_AUDIO_BECOMING_NOISY).
 * - Syncs lock-screen MediaSession for both native MediaPlayer and WebView embeds
 *   without spamming startForegroundService() from background.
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
  private static final long PREPARE_TIMEOUT_MS = 25000L;
  private static final long STALL_TIMEOUT_MS = 20000L;
  private static final long[] LIVE_BACKOFF_MS = new long[] { 1200L, 2500L, 4000L, 6000L, 8000L, 10000L };
  private static final long[] VOD_BACKOFF_MS = new long[] { 1500L, 3500L, 6000L };
  private static final String STREAM_UA =
      "Mozilla/5.0 (Linux; Android 14; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

  private static volatile PlaybackService activeInstance = null;

  static final class Snapshot {
    static volatile String title = "";
    static volatile String subtitle = "";
    static volatile boolean playing = false;
    static volatile boolean buffering = false;
    static volatile boolean reconnecting = false;
    static volatile boolean live = false;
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
        json.put("buffering", buffering);
        json.put("reconnecting", reconnecting);
        json.put("live", live);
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

  /**
   * Updates an already-running PlaybackService in WebView-embed mode directly in-process,
   * completely avoiding Android 12+ background startForegroundService() restrictions.
   * Returns true if handled in-process; false if MainActivity should start the service.
   */
  static boolean tryUpdateWebStateDirect(
      final String title,
      final String subtitle,
      final boolean playing,
      final long positionMs,
      final long durationMs,
      final float speed) {
    final PlaybackService svc = activeInstance;
    if (svc == null || !svc.inForeground || !svc.webBridgeActive) return false;
    svc.handler.post(new Runnable() {
      @Override
      public void run() {
        if (!svc.webBridgeActive) return;
        svc.applyWebState(title, subtitle, playing, positionMs, durationMs, speed);
      }
    });
    return true;
  }

  private MediaPlayer player;
  private volatile boolean prepared = false;
  private volatile boolean webBridgeActive = false;
  private volatile boolean inForeground = false;
  private volatile boolean userPaused = false;
  private volatile boolean currentIsLive = false;
  private volatile boolean currentIsHttp = false;
  private boolean resumeOnFocusGain = false;

  private MediaSession session;
  private NotificationManager notificationManager;
  private PowerManager.WakeLock wakeLock;
  private WifiManager.WifiLock wifiLock;
  private AudioManager audioManager;
  private AudioFocusRequest focusRequest;
  private final Handler handler = new Handler(Looper.getMainLooper());

  private final List<String> urls = new ArrayList<>();
  private final List<String> titles = new ArrayList<>();
  private final List<String> subtitles = new ArrayList<>();
  private final List<String> userAgents = new ArrayList<>();
  private final List<Boolean> liveFlags = new ArrayList<>();
  private String rawQueueJson = "[]";
  private long pendingStartMs = 0;
  private long lastPersistedAt = 0;
  private boolean noisyRegistered = false;

  // Auto-reconnect & stall detection state
  private int reconnectAttempts = 0;
  private long preparedAtWallMs = 0L;
  private long lastProgressPosMs = -1L;
  private long lastProgressWallMs = 0L;
  private long bufferingSinceWallMs = 0L;
  private Runnable pendingReconnect = null;

  private final Runnable prepareWatchdog = new Runnable() {
    @Override
    public void run() {
      if (!prepared && player != null) {
        releasePlayer();
        if (!userPaused && scheduleReconnectIfAllowed("تعذر الاتصال بالبث سريعاً — جاري إعادة المحاولة…")) {
          return;
        }
        Snapshot.playing = false;
        Snapshot.buffering = false;
        Snapshot.reconnecting = false;
        Snapshot.error = currentIsLive
            ? "تعذر الاتصال بالبث الإذاعي دلوقتي. اتأكد من الإنترنت وجرّب تاني."
            : "تعذر تحميل الصوت سريعاً. اتأكد من الإنترنت أو نزّل السورة لتشتغل أوفلاين.";
        keepAwake(false);
        updateNotification();
      }
    }
  };

  private final Runnable positionTicker = new Runnable() {
    @Override
    public void run() {
      MediaPlayer mp = player;
      if (mp != null && prepared) {
        try {
          long pos = mp.getCurrentPosition();
          long now = System.currentTimeMillis();
          Snapshot.positionMs = pos;

          // After 8 seconds of steady playback, reset reconnect backoff counter.
          if (Snapshot.playing && !Snapshot.buffering && reconnectAttempts > 0 && now - preparedAtWallMs > 8000L) {
            reconnectAttempts = 0;
          }

          // Detect silent mid-stream freeze on network audio (classic Android NuPlayer socket stall).
          if (Snapshot.playing && currentIsHttp) {
            if (pos != lastProgressPosMs && pos > 0) {
              lastProgressPosMs = pos;
              lastProgressWallMs = now;
              if (Snapshot.buffering && bufferingSinceWallMs == 0L) {
                Snapshot.buffering = false;
                Snapshot.reconnecting = false;
                updateNotification();
              }
            } else if (lastProgressWallMs > 0 && now - lastProgressWallMs >= STALL_TIMEOUT_MS) {
              long resumeFrom = currentIsLive ? 0L : Math.max(0L, pos);
              releasePlayer();
              pendingStartMs = resumeFrom;
              if (scheduleReconnectIfAllowed("انقطع البث لحظياً — جاري إعادة الاتصال…")) {
                return;
              }
              Snapshot.playing = false;
              Snapshot.buffering = false;
              Snapshot.reconnecting = false;
              Snapshot.error = "انقطع الاتصال بالصوت. اتأكد من الإنترنت واضغط تشغيل للمتابعة.";
              keepAwake(false);
              updateNotification();
              return;
            }
          }

          // Persist position every 10s for non-live tracks only (never pollute Continue Listening with live radio).
          if (Snapshot.playing && !currentIsLive && now - lastPersistedAt >= 10000L) {
            lastPersistedAt = now;
            persistPosition();
            publishSession();
          }
        } catch (Exception ignored) {}
      }
      // Keep watching while there is anything to watch. The ticker is the only
      // thing that notices a stalled stream, so it must never stop itself: a
      // state change used to end it and nothing ever restarted it.
      if (Snapshot.playing || Snapshot.buffering || player != null || webBridgeActive || inForeground) {
        handler.postDelayed(this, 600);
      }
    }
  };

  private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
    @Override
    public void onReceive(Context context, Intent intent) {
      if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
        resumeOnFocusGain = false;
        toggle(false);
      }
    }
  };

  private final AudioManager.OnAudioFocusChangeListener focusListener = new AudioManager.OnAudioFocusChangeListener() {
    @Override
    public void onAudioFocusChange(int focusChange) {
      if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
        // Not the end of the session. Remember that he wants sound, pause, and
        // ask for focus again: giving up here is what made one notification stop
        // playback for good, on both the native and the WebView path.
        boolean wasActive = Snapshot.playing || Snapshot.buffering;
        resumeOnFocusGain = wasActive;
        if (wasActive) {
          if (webBridgeActive) {
            MainActivity.dispatchWebMediaCommand("pause", 0L);
          } else {
            pauseInternal(false);
          }
        }
        focusRetryCount = 0;
        handler.removeCallbacks(focusRetry);
        handler.postDelayed(focusRetry, 4000);
        return;
      }

      // WebView manages its own Android AudioFocus for official YouTube embeds;
      // never let PlaybackService's focus listener pause WebView in a duel!
      if (webBridgeActive) {
        if (focusChange == AudioManager.AUDIOFOCUS_GAIN && resumeOnFocusGain) {
          resumeOnFocusGain = false;
          MainActivity.dispatchWebMediaCommand("play", 0L);
        }
        return;
      }

      if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
        boolean wasActive = Snapshot.playing || Snapshot.buffering;
        if (wasActive) {
          resumeOnFocusGain = true;
          pauseInternal(false);
        }
      } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
        if (player != null && prepared) {
          float ducked = Snapshot.volume * 0.25f;
          try { player.setVolume(ducked, ducked); } catch (Exception ignored) {}
        }
      } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
        focusRetryCount = 0;
        handler.removeCallbacks(focusRetry);
        if (player != null && prepared) {
          float v = Snapshot.volume;
          try { player.setVolume(v, v); } catch (Exception ignored) {}
        }
        if (resumeOnFocusGain) {
          resumeOnFocusGain = false;
          toggle(true);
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
    notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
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
      WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
      if (wifi != null) {
        @SuppressWarnings("deprecation")
        int mode = Build.VERSION.SDK_INT >= 29
            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
        wifiLock = wifi.createWifiLock(mode, "sabil:wifi");
        wifiLock.setReferenceCounted(false);
      }
    } catch (Exception ignored) {}

    try {
      IntentFilter noisy = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
      if (Build.VERSION.SDK_INT >= 33) {
        registerReceiver(noisyReceiver, noisy, Context.RECEIVER_NOT_EXPORTED);
      } else {
        registerReceiver(noisyReceiver, noisy);
      }
      noisyRegistered = true;
    } catch (Exception ignored) {}
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    String action = intent != null ? intent.getAction() : null;

    if (ACTION_STOP.equals(action)) {
      stopEverything();
      return START_NOT_STICKY;
    }

    if (ACTION_WEB_STOP.equals(action)) {
      if (webBridgeActive) {
        webBridgeActive = false;
        Snapshot.playing = false;
        Snapshot.buffering = false;
        Snapshot.reconnecting = false;
        abandonFocus();
        keepAwake(false);
        if (session != null) session.setActive(false);
        leaveForeground();
        stopSelf(startId);
        return START_NOT_STICKY;
      }
      // If native audio is active (or queued right behind), ignore stale web stop!
      if (!inForeground && player == null) {
        stopSelf(startId);
        return START_NOT_STICKY;
      }
      return START_STICKY;
    }

    // Any startForegroundService()-dispatched command must enter foreground immediately
    // on Android 8-15 to guarantee ForegroundServiceDidNotStartInTimeException can never happen.
    if (!inForeground && (ACTION_PLAY.equals(action) || ACTION_WEB_STATE.equals(action)
        || ACTION_TOGGLE.equals(action) || ACTION_NEXT.equals(action) || ACTION_PREVIOUS.equals(action))) {
      promoteOrNotify(buildNotification());
    }

    if (action != null) {
      if (ACTION_PLAY.equals(action)) {
        long token = intent.getLongExtra("token", System.currentTimeMillis());
        long startPos = intent.getLongExtra("startPositionMs", 0);
        if (intent.hasExtra("volume")) {
          float vol = intent.getFloatExtra("volume", Snapshot.volume);
          Snapshot.volume = Math.max(0f, Math.min(1f, vol));
        }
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
      }
    }
    return START_STICKY;
  }

  private void handleWebState(Intent intent) {
    if (!webBridgeActive) {
      cancelReconnect();
      handler.removeCallbacks(positionTicker);
      releasePlayer();
      // Release any previous native AudioFocus so WebView owns AudioFocus without contention!
      abandonFocus();
    }
    webBridgeActive = true;
    applyWebState(
        intent.getStringExtra("title"),
        intent.getStringExtra("subtitle"),
        intent.getBooleanExtra("playing", false),
        intent.getLongExtra("positionMs", 0L),
        intent.getLongExtra("durationMs", 0L),
        intent.getFloatExtra("speed", 1f)
    );
  }

  private void applyWebState(String t, String s, boolean playing, long posMs, long durMs, float speed) {
    Snapshot.title = t != null ? t : "";
    Snapshot.subtitle = s != null ? s : "";
    Snapshot.playing = playing;
    Snapshot.buffering = false;
    Snapshot.reconnecting = false;
    Snapshot.live = false;
    Snapshot.positionMs = Math.max(0L, posMs);
    Snapshot.durationMs = Math.max(0L, durMs);
    Snapshot.speed = speed > 0f ? speed : 1f;
    Snapshot.error = "";
    if (session != null) session.setActive(true);
    // Do NOT call requestFocus() here — Chromium WebView holds AudioFocus natively for the embed!
    keepAwake(playing);
    updateNotification();
  }

  private static boolean isLiveUrl(String url, String id, boolean flaggedLive) {
    if (flaggedLive) return true;
    if (id != null && id.startsWith("radio:")) return true;
    if (url == null) return false;
    String lower = url.toLowerCase();
    return lower.contains("radiojar.com") || lower.contains("qurango.net/radio/");
  }

  private void loadQueue(String queueJson, int at, long token, long startPositionMs) {
    if (queueJson == null) return;
    webBridgeActive = false;
    userPaused = false;
    resumeOnFocusGain = false;
    reconnectAttempts = 0;
    cancelReconnect();
    try {
      JSONArray items = new JSONArray(queueJson);
      urls.clear();
      titles.clear();
      subtitles.clear();
      userAgents.clear();
      liveFlags.clear();
      for (int i = 0; i < items.length(); i++) {
        JSONObject item = items.getJSONObject(i);
        String u = item.optString("url", "");
        String itemId = item.optString("id", "");
        boolean liveFlag = isLiveUrl(u, itemId, item.optBoolean("live", false));
        urls.add(u);
        titles.add(item.optString("title", ""));
        subtitles.add(item.optString("subtitle", ""));
        userAgents.add(item.optString("ua", ""));
        liveFlags.add(liveFlag);
      }
      rawQueueJson = queueJson;
      Snapshot.queueToken = token;
      Snapshot.size = urls.size();
      Snapshot.error = "";
      pendingStartMs = Math.max(0, startPositionMs);
      playAt(at, false);
    } catch (Exception failed) {
      Snapshot.playing = false;
      Snapshot.buffering = false;
      Snapshot.error = "مش عارف يقرا قائمة التشغيل.";
      keepAwake(false);
      updateNotification();
    }
  }

  private void playAt(int at, boolean isReconnect) {
    if (urls.isEmpty()) return;
    cancelReconnect();
    int index = Math.max(0, Math.min(at, urls.size() - 1));
    final String source = urls.get(index);
    final boolean isLive = index < liveFlags.size() && Boolean.TRUE.equals(liveFlags.get(index));
    final boolean isHttp = source != null && (source.startsWith("https://") || source.startsWith("http://"));

    currentIsLive = isLive;
    currentIsHttp = isHttp;
    userPaused = false;
    if (!isReconnect) {
      reconnectAttempts = 0;
    }

    Snapshot.index = index;
    Snapshot.title = titles.get(index);
    Snapshot.subtitle = subtitles.get(index);
    Snapshot.live = isLive;
    Snapshot.positionMs = isLive ? 0L : pendingStartMs;
    Snapshot.durationMs = 0;
    Snapshot.buffering = true;
    Snapshot.reconnecting = isReconnect;
    Snapshot.playing = false;
    if (!isReconnect) {
      Snapshot.error = "";
    }
    if (isLive) {
      Snapshot.speed = 1f;
    }

    handler.removeCallbacks(positionTicker);
    releasePlayer();
    keepAwake(true);
    updateNotification();

    if (source == null || source.isEmpty()) {
      Snapshot.playing = false;
      Snapshot.buffering = false;
      Snapshot.reconnecting = false;
      Snapshot.error = "مفيش رابط صوت متاح للملف ده.";
      keepAwake(false);
      updateNotification();
      return;
    }

    final int targetIndex = index;
    final long targetToken = Snapshot.queueToken;
    // Radiojar HTTPS endpoints return a 302 to an HTTP audio edge node with a short-lived token;
    // resolve fresh on every play/reconnect so OEM MediaPlayer builds never fail cross-scheme 302s.
    if (source.startsWith("https://") && source.contains("radiojar.com")) {
      new Thread(new Runnable() {
        @Override
        public void run() {
          final String resolved = resolveRedirectChain(source);
          handler.post(new Runnable() {
            @Override
            public void run() {
              if (userPaused || webBridgeActive || Snapshot.queueToken != targetToken || Snapshot.index != targetIndex) {
                return;
              }
              startMediaPlayerSource(resolved, targetIndex);
            }
          });
        }
      }, "sabil-radio-resolve").start();
      return;
    }

    startMediaPlayerSource(source, targetIndex);
  }

  private static String resolveRedirectChain(String startUrl) {
    String current = startUrl;
    for (int hop = 0; hop < 3; hop++) {
      HttpURLConnection conn = null;
      try {
        conn = (HttpURLConnection) new URL(current).openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(7000);
        conn.setReadTimeout(7000);
        conn.setRequestProperty("User-Agent", STREAM_UA);
        int code = conn.getResponseCode();
        if (code >= 300 && code < 400) {
          String loc = conn.getHeaderField("Location");
          if (loc != null && !loc.isEmpty()) {
            current = new URL(new URL(current), loc).toString();
            continue;
          }
        }
        break;
      } catch (Exception ignored) {
        break;
      } finally {
        if (conn != null) conn.disconnect();
      }
    }
    return current;
  }

  private void startMediaPlayerSource(String source, final int index) {
    try {
      requestFocus();
      final MediaPlayer mp = new MediaPlayer();
      player = mp;
      mp.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
      mp.setAudioAttributes(new AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build());

      String ua = (index < userAgents.size()) ? userAgents.get(index) : "";
      boolean isHttp = source.startsWith("https://") || source.startsWith("http://");
      if (isHttp) {
        Map<String, String> headers = new HashMap<>();
        headers.put("User-Agent", (ua != null && !ua.isEmpty()) ? ua : STREAM_UA);
        if (currentIsLive) {
          headers.put("Icy-MetaData", "0");
          headers.put("Connection", "keep-alive");
        }
        mp.setDataSource(this, Uri.parse(source), headers);
      } else {
        mp.setDataSource(source);
      }

      mp.setOnInfoListener(new MediaPlayer.OnInfoListener() {
        @Override
        public boolean onInfo(MediaPlayer mediaPlayer, int what, int extra) {
          if (mediaPlayer != player) return true;
          if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) {
            Snapshot.buffering = true;
            bufferingSinceWallMs = System.currentTimeMillis();
            updateNotification();
          } else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END) {
            Snapshot.buffering = false;
            Snapshot.reconnecting = false;
            bufferingSinceWallMs = 0L;
            lastProgressWallMs = System.currentTimeMillis();
            updateNotification();
          }
          return false;
        }
      });

      mp.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
        @Override
        public void onPrepared(MediaPlayer mediaPlayer) {
          if (mediaPlayer != player) return;
          handler.removeCallbacks(prepareWatchdog);
          prepared = true;
          preparedAtWallMs = System.currentTimeMillis();
          lastProgressWallMs = preparedAtWallMs;
          lastProgressPosMs = -1L;
          bufferingSinceWallMs = 0L;

          int rawDur = 0;
          try { rawDur = mediaPlayer.getDuration(); } catch (Exception ignored) {}
          Snapshot.durationMs = currentIsLive ? 0L : Math.max(0L, rawDur);
          Snapshot.buffering = false;
          Snapshot.reconnecting = false;
          Snapshot.error = "";

          if (!currentIsLive && pendingStartMs > 2000
              && (Snapshot.durationMs == 0 || pendingStartMs < Snapshot.durationMs - 3000)) {
            try { mediaPlayer.seekTo((int) pendingStartMs); } catch (Exception ignored) {}
            Snapshot.positionMs = pendingStartMs;
          }
          pendingStartMs = 0;

          try {
            float v = Snapshot.volume;
            mediaPlayer.setVolume(v, v);
            // NEVER alter playback speed on a live stream — faster speed starves the buffer in ~20s!
            if (!currentIsLive && Snapshot.speed != 1f) {
              mediaPlayer.setPlaybackParams(mediaPlayer.getPlaybackParams().setSpeed(Snapshot.speed));
            }
          } catch (Exception ignored) {}

          if (userPaused) {
            Snapshot.playing = false;
            keepAwake(false);
            updateNotification();
            return;
          }

          mediaPlayer.start();
          Snapshot.playing = true;
          keepAwake(true);
          updateNotification();
          if (!currentIsLive) {
            persistPosition();
          }
          handler.removeCallbacks(positionTicker);
          handler.postDelayed(positionTicker, 600);
        }
      });

      mp.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
        @Override
        public void onCompletion(MediaPlayer mediaPlayer) {
          if (mediaPlayer != player) return;
          handler.removeCallbacks(positionTicker);

          // Live radio streams NEVER genuinely "end" — onCompletion means the socket dropped/rotated.
          if (currentIsLive) {
            releasePlayer();
            if (!userPaused && scheduleReconnectIfAllowed("انقطع البث لحظياً — جاري إعادة الاتصال…")) {
              return;
            }
            Snapshot.playing = false;
            Snapshot.buffering = false;
            Snapshot.reconnecting = false;
            Snapshot.error = "انقطع البث الإذاعي. اتأكد من الإنترنت واضغط تشغيل للمتابعة.";
            keepAwake(false);
            updateNotification();
            return;
          }

          pendingStartMs = 0;
          if (Snapshot.index + 1 < urls.size()) {
            playAt(Snapshot.index + 1, false);
          } else {
            Snapshot.playing = false;
            Snapshot.buffering = false;
            Snapshot.positionMs = 0;
            keepAwake(false);
            persistPosition();
            updateNotification();
          }
        }
      });

      mp.setOnErrorListener(new MediaPlayer.OnErrorListener() {
        @Override
        public boolean onError(MediaPlayer mediaPlayer, int what, int extra) {
          if (mediaPlayer != player) return true;
          handler.removeCallbacks(prepareWatchdog);
          handler.removeCallbacks(positionTicker);
          long resumeFrom = (!currentIsLive && prepared) ? Math.max(0L, Snapshot.positionMs) : pendingStartMs;
          releasePlayer();

          if (!userPaused && currentIsHttp) {
            if (!currentIsLive && resumeFrom > 2000L) {
              pendingStartMs = resumeFrom;
            }
            String retryMsg = currentIsLive
                ? "ضعف الاتصال لحظياً — جاري إعادة البث تلقائياً…"
                : "ضعف الاتصال — جاري استئناف التشغيل تلقائياً…";
            if (scheduleReconnectIfAllowed(retryMsg)) {
              return true;
            }
          }

          Snapshot.playing = false;
          Snapshot.buffering = false;
          Snapshot.reconnecting = false;
          Snapshot.error = currentIsLive
              ? "تعذر تشغيل البث الإذاعي دلوقتي. اتأكد من الإنترنت وجرّب تاني."
              : "التلاوة مش راضية تشتغل دلوقتي. اتأكد من النت أو نزّلها عشان تشتغل أوفلاين.";
          keepAwake(false);
          updateNotification();
          return true;
        }
      });

      mp.prepareAsync();
      handler.removeCallbacks(prepareWatchdog);
      handler.postDelayed(prepareWatchdog, PREPARE_TIMEOUT_MS);
    } catch (Exception failed) {
      handler.removeCallbacks(prepareWatchdog);
      releasePlayer();
      if (!userPaused && currentIsHttp && scheduleReconnectIfAllowed("جاري إعادة الاتصال بالصوت…")) {
        return;
      }
      Snapshot.playing = false;
      Snapshot.buffering = false;
      Snapshot.reconnecting = false;
      Snapshot.error = "مش عارف يشغّل الملف الصوتي ده. جرّب تاني.";
      keepAwake(false);
      updateNotification();
    }
  }

  private boolean scheduleReconnectIfAllowed(String note) {
    long[] table = currentIsLive ? LIVE_BACKOFF_MS : VOD_BACKOFF_MS;
    if (reconnectAttempts >= table.length) return false;
    long delay = table[reconnectAttempts];
    reconnectAttempts++;

    Snapshot.playing = false;
    Snapshot.buffering = true;
    Snapshot.reconnecting = true;
    Snapshot.error = note;
    keepAwake(true);
    updateNotification();

    final int targetIndex = Snapshot.index;
    final long targetToken = Snapshot.queueToken;
    cancelReconnect();
    pendingReconnect = new Runnable() {
      @Override
      public void run() {
        pendingReconnect = null;
        if (userPaused || webBridgeActive || Snapshot.queueToken != targetToken || Snapshot.index != targetIndex) {
          return;
        }
        playAt(targetIndex, true);
      }
    };
    handler.postDelayed(pendingReconnect, delay);
    return true;
  }

  private void cancelReconnect() {
    if (pendingReconnect != null) {
      handler.removeCallbacks(pendingReconnect);
      pendingReconnect = null;
    }
  }

  /** How many times we have asked for focus back after losing it. */
  private int focusRetryCount = 0;

  /**
   * Focus is taken by other apps for a moment and then released. Asking again on
   * a timer is what turns "stopped until he presses play" into "resumed by
   * itself".
   */
  private final Runnable focusRetry = new Runnable() {
    @Override
    public void run() {
      if (!resumeOnFocusGain) return;
      if (focusRetryCount++ >= 5) {
        resumeOnFocusGain = false;
        return;
      }
      requestFocus();
      handler.postDelayed(this, 5000);
    }
  };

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
            .setWillPauseWhenDucked(false)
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

    if (play) {
      userPaused = false;
      resumeOnFocusGain = false;
      // For live radio or a previously errored/released player, reconnect cleanly on Play!
      if (player == null || !prepared) {
        if (!urls.isEmpty()) {
          reconnectAttempts = 0;
          if (!currentIsLive && Snapshot.positionMs > 2000L) {
            pendingStartMs = Snapshot.positionMs;
          }
          playAt(Snapshot.index, false);
        }
        return;
      }
      try {
        if (!player.isPlaying()) {
          requestFocus();
          player.start();
          Snapshot.playing = true;
          Snapshot.error = "";
          lastProgressWallMs = System.currentTimeMillis();
          keepAwake(true);
          handler.removeCallbacks(positionTicker);
          handler.postDelayed(positionTicker, 600);
          updateNotification();
        }
      } catch (Exception ignored) {
        playAt(Snapshot.index, false);
      }
    } else {
      pauseInternal(true);
    }
  }

  private void pauseInternal(boolean initiatedByUser) {
    if (initiatedByUser) {
      userPaused = true;
      resumeOnFocusGain = false;
    }
    cancelReconnect();
    Snapshot.buffering = false;
    Snapshot.reconnecting = false;
    handler.removeCallbacks(positionTicker);

    if (player != null && prepared) {
      try {
        if (player.isPlaying()) {
          player.pause();
        }
        if (!currentIsLive) {
          Snapshot.positionMs = player.getCurrentPosition();
          persistPosition();
        }
      } catch (Exception ignored) {}
    }
    // For live streams paused by the user, release the stale HTTP socket so pressing Play later
    // reconnects to the live edge with a fresh token instead of playing stale buffered audio.
    if (initiatedByUser && currentIsLive) {
      releasePlayer();
    }
    Snapshot.playing = false;
    keepAwake(false);
    updateNotification();
  }

  private void step(int by) {
    if (webBridgeActive) {
      MainActivity.dispatchWebMediaCommand(by > 0 ? "next" : "prev", 0L);
      return;
    }
    int next = Snapshot.index + by;
    if (next >= 0 && next < urls.size()) {
      pendingStartMs = 0;
      playAt(next, false);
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
    if (currentIsLive || player == null || !prepared) return;
    try {
      long clamped = Math.max(0, Snapshot.durationMs > 0 ? Math.min(positionMs, Snapshot.durationMs) : positionMs);
      player.seekTo((int) clamped);
      Snapshot.positionMs = clamped;
      lastProgressPosMs = clamped;
      lastProgressWallMs = System.currentTimeMillis();
      persistPosition();
      updateNotification();
    } catch (Exception ignored) {}
  }

  private void setSpeed(float speed) {
    if (currentIsLive) {
      Snapshot.speed = 1f;
      return;
    }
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

  /** Persist exact position + queue so resuming after the app is killed works cleanly (non-live only). */
  private void persistPosition() {
    if (currentIsLive) return;
    try {
      long pos = livePositionMs();
      String currentUrl = (Snapshot.index >= 0 && Snapshot.index < urls.size()) ? urls.get(Snapshot.index) : "";
      if (isLiveUrl(currentUrl, null, false)) return;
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
    try {
      if (wakeLock != null) {
        if (on) {
          if (!wakeLock.isHeld()) wakeLock.acquire(6 * 60 * 60 * 1000L);
        } else if (wakeLock.isHeld()) {
          wakeLock.release();
        }
      }
    } catch (Exception ignored) {}

    try {
      if (wifiLock != null) {
        if (on) {
          if (!wifiLock.isHeld()) wifiLock.acquire();
        } else if (wifiLock.isHeld()) {
          wifiLock.release();
        }
      }
    } catch (Exception ignored) {}
  }

  private void leaveForeground() {
    if (!inForeground) return;
    inForeground = false;
    try {
      if (Build.VERSION.SDK_INT >= 24) {
        stopForeground(STOP_FOREGROUND_REMOVE);
      } else {
        stopForeground(true);
      }
    } catch (Exception ignored) {}
  }

  private void stopEverything() {
    userPaused = true;
    resumeOnFocusGain = false;
    cancelReconnect();
    handler.removeCallbacks(positionTicker);
    if (webBridgeActive) {
      webBridgeActive = false;
      MainActivity.dispatchWebMediaCommand("stop", 0L);
    } else if (!currentIsLive) {
      persistPosition();
    }
    releasePlayer();
    abandonFocus();
    Snapshot.playing = false;
    Snapshot.buffering = false;
    Snapshot.reconnecting = false;
    keepAwake(false);
    if (session != null) session.setActive(false);
    leaveForeground();
    stopSelf();
  }

  private void releasePlayer() {
    handler.removeCallbacks(prepareWatchdog);
    prepared = false;
    bufferingSinceWallMs = 0L;
    if (player != null) {
      MediaPlayer mp = player;
      player = null;
      try { mp.setOnPreparedListener(null); } catch (Exception ignored) {}
      try { mp.setOnCompletionListener(null); } catch (Exception ignored) {}
      try { mp.setOnErrorListener(null); } catch (Exception ignored) {}
      try { mp.setOnInfoListener(null); } catch (Exception ignored) {}
      try {
        mp.reset();
        mp.release();
      } catch (Exception ignored) {}
    }
  }

  private void createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || notificationManager == null) return;
    NotificationChannel channel = new NotificationChannel(CHANNEL, "التشغيل", NotificationManager.IMPORTANCE_LOW);
    channel.setDescription("التلاوة والإذاعة والدروس في الخلفية");
    channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    notificationManager.createNotificationChannel(channel);
  }

  private Notification buildNotification() {
    Intent open = new Intent(this, MainActivity.class);
    open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    PendingIntent content = PendingIntent.getActivity(
        this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        ? new Notification.Builder(this, CHANNEL)
        : new Notification.Builder(this);

    boolean active = Snapshot.playing || Snapshot.buffering;
    String sub = Snapshot.reconnecting
        ? "جاري إعادة الاتصال بالبث…"
        : (Snapshot.buffering ? "جاري التحميل…" : Snapshot.subtitle);

    builder.setContentTitle(Snapshot.title.isEmpty() ? "سبيل" : Snapshot.title)
        .setContentText(sub)
        .setSmallIcon(active ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause)
        .setContentIntent(content)
        .setOngoing(active)
        .setOnlyAlertOnce(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC);

    builder.addAction(new Notification.Action.Builder(
        android.R.drawable.ic_media_previous, "اللي قبله", command(ACTION_PREVIOUS)).build());
    builder.addAction(new Notification.Action.Builder(
        active ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
        active ? "إيقاف مؤقت" : "تشغيل",
        command(ACTION_TOGGLE)).build());
    builder.addAction(new Notification.Action.Builder(
        android.R.drawable.ic_media_next, "اللي بعده", command(ACTION_NEXT)).build());

    if (session != null) {
      Notification.MediaStyle style = new Notification.MediaStyle()
          .setMediaSession(session.getSessionToken())
          .setShowActionsInCompactView(0, 1, 2);
      builder.setStyle(style);
    }
    return builder.build();
  }

  private void promoteOrNotify(Notification notif) {
    try {
      if (!inForeground) {
        if (Build.VERSION.SDK_INT >= 29) {
          startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
          startForeground(NOTIFICATION_ID, notif);
        }
        inForeground = true;
      } else if (notificationManager != null) {
        notificationManager.notify(NOTIFICATION_ID, notif);
      }
    } catch (Exception ignored) {
      // Best-effort notification update if OS temporarily throttles FGS
    }
  }

  private void updateNotification() {
    long pos = livePositionMs();
    Snapshot.positionMs = pos;
    promoteOrNotify(buildNotification());
    publishSession();
  }

  private PendingIntent command(String action) {
    Intent intent = new Intent(this, PlaybackService.class);
    intent.setAction(action);
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      return PendingIntent.getForegroundService(this, action.hashCode(), intent, flags);
    }
    return PendingIntent.getService(this, action.hashCode(), intent, flags);
  }

  private void publishSession() {
    if (session == null) return;
    MediaMetadata metadata = new MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_TITLE, Snapshot.title)
        .putString(MediaMetadata.METADATA_KEY_ARTIST, Snapshot.subtitle)
        .putLong(MediaMetadata.METADATA_KEY_DURATION, currentIsLive ? -1L : Snapshot.durationMs)
        .build();
    session.setMetadata(metadata);

    long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
        | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT
        | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP;
    if (!currentIsLive) {
      actions |= PlaybackState.ACTION_SEEK_TO;
    }
    int pbState = Snapshot.buffering
        ? PlaybackState.STATE_BUFFERING
        : (Snapshot.playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED);

    PlaybackState state = new PlaybackState.Builder()
        .setActions(actions)
        .setState(pbState, currentIsLive ? PlaybackState.PLAYBACK_POSITION_UNKNOWN : Snapshot.positionMs,
            Snapshot.playing ? Snapshot.speed : 0f)
        .build();
    session.setPlaybackState(state);
  }

  @Override
  public void onTaskRemoved(Intent rootIntent) {
    if (!currentIsLive) persistPosition();
    super.onTaskRemoved(rootIntent);
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public void onDestroy() {
    cancelReconnect();
    handler.removeCallbacks(positionTicker);
    if (!currentIsLive) persistPosition();
    releasePlayer();
    abandonFocus();
    keepAwake(false);
    inForeground = false;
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
