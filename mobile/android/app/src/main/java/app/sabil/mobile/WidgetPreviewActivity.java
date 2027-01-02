package app.sabil.mobile;

import android.app.Activity;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * TEST-ONLY: بيعرض ويدجت صبل على الجهاز عن طريق AppWidgetHost حقيقي، عشان
 * نتأكد من الـRemoteViews اللي الويدجت بيرسمها من غير لانشر. ما ينفعش يروح main.
 */
public class WidgetPreviewActivity extends Activity {
  private AppWidgetHost host;
  private int widgetId = -1;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setPadding(24, 48, 24, 24);
    TextView status = new TextView(this);
    status.setText("binding…");
    root.addView(status);
    FrameLayout holder = new FrameLayout(this);
    root.addView(holder, new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
    setContentView(root);

    try {
      AppWidgetManager mgr = AppWidgetManager.getInstance(this);
      ComponentName cn = new ComponentName(this, SabilPrayerWidget.class);
      host = new AppWidgetHost(this, 1024);
      host.startListening();
      widgetId = host.allocateAppWidgetId();
      boolean ok = mgr.bindAppWidgetIdIfAllowed(widgetId, cn);
      status.setText("bind=" + ok + " id=" + widgetId);
      if (!ok) {
        // مسار تاني: طلب تثبيت الويدجت على اللانشر من خلال حوار النظام.
        android.app.PendingIntent cb = android.app.PendingIntent.getBroadcast(
            this, 0, new android.content.Intent("app.sabil.PIN_RESULT"),
            android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
        boolean asked = mgr.requestPinAppWidget(cn, null, cb);
        status.setText("bind=false id=" + widgetId + " pinRequested=" + asked);
      }
      if (ok) {
        AppWidgetProviderInfo info = mgr.getAppWidgetInfo(widgetId);
        View v = host.createView(this, widgetId, info);
        holder.addView(v, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        SabilPrayerWidget.refreshAll(this);
      }
    } catch (Exception e) {
      status.setText("error: " + e);
    }
  }

  @Override
  protected void onDestroy() {
    try {
      if (host != null) {
        if (widgetId != -1) host.deleteAppWidgetId(widgetId);
        host.stopListening();
      }
    } catch (Exception ignored) {}
    super.onDestroy();
  }
}
