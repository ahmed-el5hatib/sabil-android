package app.sabil.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Receives scheduled Prayer Adhan, Pre-Adhan, Missed-Prayer Nudge, End-of-Day
 * Report, Quick-Action ("تمت الصلاة ✓", "إيقاف الأذان", "ذكّرني بعد ١٠ د"), and
 * device BOOT_COMPLETED broadcasts.
 */
public class AdhanReceiver extends BroadcastReceiver {

  static final String ACTION_ADHAN_ALARM = "app.sabil.mobile.ADHAN_ALARM";
  static final String ACTION_MARK_PRAYED = "app.sabil.mobile.MARK_PRAYED";
  static final String ACTION_STOP_ADHAN = "app.sabil.mobile.STOP_ADHAN";
  static final String ACTION_SNOOZE = "app.sabil.mobile.SNOOZE_PRAYER";

  static final String CHANNEL_REMINDERS = "sabil-prayer-reminders";
  private static final String PREFS = "sabil";
  private static final String KEY_MARKED = "adhan.nativeMarked";

  @Override
  public void onReceive(Context context, Intent intent) {
    if (context == null || intent == null || intent.getAction() == null) return;
    String action = intent.getAction();

    if (Intent.ACTION_BOOT_COMPLETED.equals(action)
        || Intent.ACTION_TIME_CHANGED.equals(action)
        || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
        || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
      AdhanScheduler.rescheduleStored(context);
      return;
    }

    if (ACTION_STOP_ADHAN.equals(action)) {
      Intent stop = new Intent(context, AdhanService.class);
      stop.setAction(AdhanService.ACTION_STOP);
      try { context.startService(stop); } catch (Exception ignored) {}
      return;
    }

    if (ACTION_MARK_PRAYED.equals(action)) {
      String dayKey = intent.getStringExtra("dayKey");
      String prayer = intent.getStringExtra("prayer");
      int notifId = intent.getIntExtra("notifId", -1);
      recordNativeMarkedPrayer(context, dayKey, prayer);
      SabilPrayerWidget.incrementTodayCountAndRefresh(context);
      // Stop Adhan sound if currently playing
      Intent stop = new Intent(context, AdhanService.class);
      stop.setAction(AdhanService.ACTION_STOP);
      try { context.startService(stop); } catch (Exception ignored) {}
      if (notifId > 0) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(notifId);
      }
      return;
    }

    if (ACTION_SNOOZE.equals(action)) {
      int notifId = intent.getIntExtra("notifId", -1);
      if (notifId > 0) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(notifId);
      }
      AdhanScheduler.scheduleSnooze(
          context,
          intent.getStringExtra("dayKey"),
          intent.getStringExtra("prayer"),
          intent.getStringExtra("title"),
          intent.getStringExtra("body"),
          10
      );
      return;
    }

    if (ACTION_ADHAN_ALARM.equals(action)) {
      String kind = intent.getStringExtra("kind");
      String prayer = intent.getStringExtra("prayer");
      String dayKey = intent.getStringExtra("dayKey");
      String title = intent.getStringExtra("title");
      String body = intent.getStringExtra("body");
      String sound = intent.getStringExtra("sound");
      int id = intent.getIntExtra("id", 7000);

      // Skip missed-prayer nudge if already marked from an earlier notification
      if ("missed".equals(kind) && wasMarkedNatively(context, dayKey, prayer)) {
        return;
      }

      boolean playAudio = sound != null && !sound.isEmpty() && !"silent".equals(sound);
      if (playAudio && "adhan".equals(kind)) {
        Intent svc = new Intent(context, AdhanService.class);
        svc.setAction(AdhanService.ACTION_PLAY_ADHAN);
        svc.putExtra("title", title == null ? "الأذان الآن" : title);
        svc.putExtra("body", body == null ? "" : body);
        svc.putExtra("sound", sound);
        svc.putExtra("prayer", prayer == null ? "" : prayer);
        svc.putExtra("dayKey", dayKey == null ? "" : dayKey);
        svc.putExtra("fadeIn", intent.getBooleanExtra("fadeIn", true));
        svc.putExtra("volumeButtonStop", intent.getBooleanExtra("volumeButtonStop", true));
        svc.putExtra("flipToSilence", intent.getBooleanExtra("flipToSilence", false));
        SabilPrayerWidget.refreshAll(context);
        try {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(svc);
          } else {
            context.startService(svc);
          }
          return;
        } catch (Exception ignored) {
          // Fall back to regular notification below
        }
      }

      showReminderNotification(context, id, kind, dayKey, prayer, title, body);
    }
  }

  private static void showReminderNotification(
      Context context, int id, String kind, String dayKey, String prayer, String title, String body) {
    NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
    if (nm == null) return;
    ensureChannel(nm);

    Intent open = new Intent(context, MainActivity.class);
    open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    if ("eod".equals(kind)) {
      open.putExtra("sabilQuery", "tab=salati&sub=report");
    } else if ("adhkar-morning".equals(kind) || "adhkar-evening".equals(kind)) {
      open.putExtra("sabilQuery", "tab=adhkar");
    } else if ("friday-kahf".equals(kind)) {
      open.putExtra("sabilQuery", "tab=mushaf&page=293");
    } else {
      open.putExtra("sabilQuery", "tab=salati");
    }
    PendingIntent contentPi = PendingIntent.getActivity(
        context, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        ? new Notification.Builder(context, CHANNEL_REMINDERS)
        : new Notification.Builder(context);

    builder.setContentTitle(title == null || title.isEmpty() ? "سبيل" : title)
        .setContentText(body == null ? "" : body)
        .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setContentIntent(contentPi)
        .setAutoCancel(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC);

    if (prayer != null && !prayer.isEmpty() && ("missed".equals(kind) || "adhan".equals(kind))) {
      Intent markIntent = new Intent(context, AdhanReceiver.class);
      markIntent.setAction(ACTION_MARK_PRAYED);
      markIntent.putExtra("dayKey", dayKey == null ? "" : dayKey);
      markIntent.putExtra("prayer", prayer);
      markIntent.putExtra("notifId", id);
      PendingIntent markPi = PendingIntent.getBroadcast(
          context, id + 20000, markIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      builder.addAction(new Notification.Action.Builder(
          android.R.drawable.checkbox_on_background, "تمت الصلاة ✓", markPi).build());
    }

    if ("missed".equals(kind) && prayer != null && !prayer.isEmpty()) {
      Intent snoozeIntent = new Intent(context, AdhanReceiver.class);
      snoozeIntent.setAction(ACTION_SNOOZE);
      snoozeIntent.putExtra("dayKey", dayKey == null ? "" : dayKey);
      snoozeIntent.putExtra("prayer", prayer);
      snoozeIntent.putExtra("title", title == null ? "" : title);
      snoozeIntent.putExtra("body", body == null ? "" : body);
      snoozeIntent.putExtra("notifId", id);
      PendingIntent snoozePi = PendingIntent.getBroadcast(
          context, id + 30000, snoozeIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      builder.addAction(new Notification.Action.Builder(
          android.R.drawable.ic_popup_reminder, "ذكّرني بعد ١٠ د", snoozePi).build());
    }

    nm.notify(id, builder.build());
  }

  private static void ensureChannel(NotificationManager nm) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationChannel ch = new NotificationChannel(
        CHANNEL_REMINDERS, "تنبيهات الصلوات وتقرير اليوم", NotificationManager.IMPORTANCE_HIGH);
    ch.setDescription("تذكيرات ما قبل الأذان والصلوات وتقرير نهاية اليوم");
    ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    nm.createNotificationChannel(ch);
  }

  private static void recordNativeMarkedPrayer(Context context, String dayKey, String prayer) {
    if (dayKey == null || dayKey.isEmpty() || prayer == null || prayer.isEmpty()) return;
    try {
      SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
      JSONArray arr = new JSONArray(prefs.getString(KEY_MARKED, "[]"));
      JSONObject entry = new JSONObject();
      entry.put("dayKey", dayKey);
      entry.put("prayer", prayer);
      arr.put(entry);
      prefs.edit().putString(KEY_MARKED, arr.toString()).apply();
    } catch (Exception ignored) {}
  }

  private static boolean wasMarkedNatively(Context context, String dayKey, String prayer) {
    if (dayKey == null || prayer == null) return false;
    try {
      SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
      JSONArray arr = new JSONArray(prefs.getString(KEY_MARKED, "[]"));
      for (int i = 0; i < arr.length(); i++) {
        JSONObject item = arr.optJSONObject(i);
        if (item != null && dayKey.equals(item.optString("dayKey")) && prayer.equals(item.optString("prayer"))) {
          return true;
        }
      }
    } catch (Exception ignored) {}
    return false;
  }

  static String consumeMarkedJson(Context context) {
    try {
      SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
      String raw = prefs.getString(KEY_MARKED, "[]");
      if (raw != null && !"[]".equals(raw)) {
        prefs.edit().putString(KEY_MARKED, "[]").apply();
      }
      return raw == null ? "[]" : raw;
    } catch (Exception ignored) {
      return "[]";
    }
  }
}
