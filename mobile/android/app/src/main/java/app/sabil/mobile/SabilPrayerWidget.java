package app.sabil.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 100% offline Android Home Screen Widget displaying the next Prayer, live
 * countdown, Hijri date, and today's completed prayer count (X / ٥).
 */
public class SabilPrayerWidget extends AppWidgetProvider {

  private static final String PREFS = "sabil";
  private static final String KEY_WIDGET_SUMMARY = "widget.summary.json";

  static void saveSummaryAndRefresh(Context context, String summaryJson) {
    if (context == null || summaryJson == null || summaryJson.isEmpty()) return;
    SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    prefs.edit().putString(KEY_WIDGET_SUMMARY, summaryJson).apply();
    refreshAll(context);
  }

  static void incrementTodayCountAndRefresh(Context context) {
    if (context == null) return;
    try {
      SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
      String raw = prefs.getString(KEY_WIDGET_SUMMARY, "");
      if (raw != null && !raw.isEmpty()) {
        JSONObject obj = new JSONObject(raw);
        int done = obj.optInt("prayersDone", 0);
        if (done < 5) {
          obj.put("prayersDone", done + 1);
          prefs.edit().putString(KEY_WIDGET_SUMMARY, obj.toString()).apply();
        }
      }
    } catch (Exception ignored) {}
    refreshAll(context);
  }

  static void refreshAll(Context context) {
    if (context == null) return;
    try {
      AppWidgetManager mgr = AppWidgetManager.getInstance(context);
      int[] ids = mgr.getAppWidgetIds(new ComponentName(context, SabilPrayerWidget.class));
      if (ids != null && ids.length > 0) {
        for (int id : ids) {
          updateOne(context, mgr, id);
        }
      }
    } catch (Exception ignored) {}
  }

  @Override
  public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
    if (context == null || appWidgetManager == null || appWidgetIds == null) return;
    for (int id : appWidgetIds) {
      updateOne(context, appWidgetManager, id);
    }
  }

  private static void updateOne(Context context, AppWidgetManager mgr, int widgetId) {
    String pkg = context.getPackageName();
    int layoutId = context.getResources().getIdentifier("widget_prayer", "layout", pkg);
    if (layoutId == 0) return;

    RemoteViews views = new RemoteViews(pkg, layoutId);
    int idRoot = context.getResources().getIdentifier("widget_root", "id", pkg);
    int idHeader = context.getResources().getIdentifier("widget_header", "id", pkg);
    int idHijri = context.getResources().getIdentifier("widget_hijri", "id", pkg);
    int idName = context.getResources().getIdentifier("widget_next_name", "id", pkg);
    int idTime = context.getResources().getIdentifier("widget_next_time", "id", pkg);
    int idCount = context.getResources().getIdentifier("widget_countdown", "id", pkg);
    int idProg = context.getResources().getIdentifier("widget_progress", "id", pkg);

    String city = "سبيل";
    String hijri = "";
    String nextName = "افتح سبيل";
    String nextClock = "";
    String countdown = "اضغط لتحديث المواقيت";
    int prayersDone = 0;

    try {
      SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
      String raw = prefs.getString(KEY_WIDGET_SUMMARY, "");
      if (raw != null && !raw.isEmpty()) {
        JSONObject obj = new JSONObject(raw);
        city = obj.optString("city", "سبيل");
        hijri = obj.optString("hijri", "");
        prayersDone = Math.max(0, Math.min(5, obj.optInt("prayersDone", 0)));
        JSONArray items = obj.optJSONArray("items");
        long now = System.currentTimeMillis();
        if (items != null && items.length() > 0) {
          JSONObject chosen = items.optJSONObject(items.length() - 1);
          for (int i = 0; i < items.length(); i++) {
            JSONObject cand = items.optJSONObject(i);
            if (cand != null && cand.optLong("atMs", 0L) > now) {
              chosen = cand;
              break;
            }
          }
          if (chosen != null) {
            nextName = chosen.optString("name", "الصلاة القادمة");
            nextClock = chosen.optString("clock", "");
            long diffMin = Math.max(1L, (chosen.optLong("atMs", now) - now + 30_000L) / 60_000L);
            countdown = formatCountdown(diffMin);
          }
        }
      }
    } catch (Exception ignored) {}

    if (idHeader != 0) views.setTextViewText(idHeader, "سبيل · " + city);
    if (idHijri != 0) views.setTextViewText(idHijri, hijri);
    if (idName != 0) views.setTextViewText(idName, nextName);
    if (idTime != 0) views.setTextViewText(idTime, nextClock);
    if (idCount != 0) views.setTextViewText(idCount, countdown);
    if (idProg != 0) views.setTextViewText(idProg, "صلوات اليوم: " + toArabicDigits(prayersDone) + " من ٥");

    Intent open = new Intent(context, MainActivity.class);
    open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    open.putExtra("sabilQuery", "tab=salati");
    PendingIntent pi = PendingIntent.getActivity(
        context, 7701, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    if (idRoot != 0) views.setOnClickPendingIntent(idRoot, pi);

    mgr.updateAppWidget(widgetId, views);
  }

  private static String formatCountdown(long totalMin) {
    if (totalMin < 60L) {
      return "باقي " + toArabicDigits(totalMin) + " د";
    }
    long h = totalMin / 60L;
    long m = totalMin % 60L;
    if (m == 0L) return "باقي " + toArabicDigits(h) + " س";
    return "باقي " + toArabicDigits(h) + " س " + toArabicDigits(m) + " د";
  }

  private static String toArabicDigits(long n) {
    String s = String.valueOf(n);
    StringBuilder sb = new StringBuilder(s.length());
    for (int i = 0; i < s.length(); i++) {
      char c = s.charAt(i);
      if (c >= '0' && c <= '9') sb.append((char) ('\u0660' + (c - '0')));
      else sb.append(c);
    }
    return sb.toString();
  }
}
