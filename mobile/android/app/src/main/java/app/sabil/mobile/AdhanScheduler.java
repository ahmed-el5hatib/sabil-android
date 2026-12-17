package app.sabil.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Schedules exact local Prayer Adhan, Pre-Adhan, Missed-Prayer Nudge, and
 * End-of-Day Muhasabah Report alarms using Android's AlarmManager.
 *
 * Zero background battery-draining services — alarms wake cleanly even in Doze
 * mode and automatically re-register after phone reboot (BOOT_COMPLETED).
 */
final class AdhanScheduler {

  private static final String TAG = "SabilAdhan";
  private static final String PREFS = "sabil";
  private static final String KEY_ALARMS = "adhan.alarms.json";
  private static final String KEY_IDS = "adhan.alarmIds.json";

  private AdhanScheduler() {}

  static void scheduleFromJson(Context context, String alarmsJson) {
    if (context == null || alarmsJson == null) return;
    SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    cancelPrevious(context, prefs);
    prefs.edit().putString(KEY_ALARMS, alarmsJson).apply();
    scheduleArray(context, prefs, alarmsJson);
  }

  static void rescheduleStored(Context context) {
    if (context == null) return;
    SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    String stored = prefs.getString(KEY_ALARMS, "");
    if (stored == null || stored.isEmpty()) return;
    cancelPrevious(context, prefs);
    scheduleArray(context, prefs, stored);
  }

  static void scheduleSnooze(Context context, String dayKey, String prayer, String title, String body, int delayMinutes) {
    if (context == null) return;
    AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
    if (am == null) return;
    long triggerAt = System.currentTimeMillis() + Math.max(1, delayMinutes) * 60_000L;
    int reqId = 9500 + (prayer == null ? 0 : Math.abs(prayer.hashCode()) % 400);
    Intent intent = new Intent(context, AdhanReceiver.class);
    intent.setAction(AdhanReceiver.ACTION_ADHAN_ALARM);
    intent.putExtra("id", reqId);
    intent.putExtra("kind", "missed");
    intent.putExtra("prayer", prayer == null ? "" : prayer);
    intent.putExtra("dayKey", dayKey == null ? "" : dayKey);
    intent.putExtra("title", title == null ? "تذكير بالصلاة" : title);
    intent.putExtra("body", body == null ? "" : body);
    intent.putExtra("sound", "silent");
    PendingIntent pi = PendingIntent.getBroadcast(
        context, reqId, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    setSafeExact(am, triggerAt, pi);
  }

  private static void cancelPrevious(Context context, SharedPreferences prefs) {
    AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
    if (am == null) return;
    try {
      String raw = prefs.getString(KEY_IDS, "[]");
      JSONArray ids = new JSONArray(raw);
      for (int i = 0; i < ids.length(); i++) {
        int id = ids.optInt(i, -1);
        if (id < 0) continue;
        Intent intent = new Intent(context, AdhanReceiver.class);
        intent.setAction(AdhanReceiver.ACTION_ADHAN_ALARM);
        PendingIntent pi = PendingIntent.getBroadcast(
            context, id, intent, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (pi != null) {
          am.cancel(pi);
          pi.cancel();
        }
      }
    } catch (Exception ignored) {}
  }

  private static void scheduleArray(Context context, SharedPreferences prefs, String alarmsJson) {
    AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
    if (am == null) return;
    JSONArray activeIds = new JSONArray();
    long now = System.currentTimeMillis();
    try {
      JSONArray arr = new JSONArray(alarmsJson);
      for (int i = 0; i < arr.length(); i++) {
        JSONObject item = arr.optJSONObject(i);
        if (item == null) continue;
        long at = item.optLong("triggerAtMs", 0L);
        if (at <= now + 3000L) continue;
        int id = item.optInt("id", 3000 + i);

        Intent intent = new Intent(context, AdhanReceiver.class);
        intent.setAction(AdhanReceiver.ACTION_ADHAN_ALARM);
        intent.putExtra("id", id);
        intent.putExtra("kind", item.optString("kind", "adhan"));
        intent.putExtra("prayer", item.optString("prayer", ""));
        intent.putExtra("dayKey", item.optString("dayKey", ""));
        intent.putExtra("title", item.optString("title", "سبيل"));
        intent.putExtra("body", item.optString("body", ""));
        intent.putExtra("sound", item.optString("sound", "silent"));
        intent.putExtra("fadeIn", item.optBoolean("fadeIn", true));
        intent.putExtra("volumeButtonStop", item.optBoolean("volumeButtonStop", true));
        intent.putExtra("flipToSilence", item.optBoolean("flipToSilence", false));

        PendingIntent pi = PendingIntent.getBroadcast(
            context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        setSafeExact(am, at, pi);
        activeIds.put(id);
      }
    } catch (Exception failed) {
      Log.w(TAG, "scheduleArray failed: " + failed);
    }
    prefs.edit().putString(KEY_IDS, activeIds.toString()).apply();
  }

  private static void setSafeExact(AlarmManager am, long triggerAtMs, PendingIntent pi) {
    try {
      if (Build.VERSION.SDK_INT >= 31) {
        if (am.canScheduleExactAlarms()) {
          am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        } else {
          am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        }
      } else {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
      }
    } catch (SecurityException se) {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
    } catch (Exception ignored) {}
  }
}
