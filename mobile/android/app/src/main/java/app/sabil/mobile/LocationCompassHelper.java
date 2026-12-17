package app.sabil.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.util.List;
import java.util.Locale;

/**
 * 100% on-device GPS Location & True-North Magnetic Qibla Compass helper.
 *
 * - Uses stock Android LocationManager + SensorManager (zero Play Services).
 * - Coordinates stay strictly on-device; only requested on explicit user tap.
 * - Compass sensor registers ONLY while the Qibla screen is open and unregisters
 *   immediately on leave/pause so idle battery impact is zero.
 */
final class LocationCompassHelper {

  static final int REQ_LOCATION = 103;

  interface LocationCallback {
    void onResult(String json);
  }

  interface CompassCallback {
    void onHeading(float trueNorthDeg, int accuracy);
  }

  private final Activity activity;
  private final Handler main = new Handler(Looper.getMainLooper());
  private LocationCallback pendingLocationCb = null;
  private LocationListener activeListener = null;
  private Runnable locationTimeout = null;

  private SensorManager sensorManager;
  private Sensor rotationSensor;
  private Sensor accelSensor;
  private Sensor magSensor;
  private CompassCallback compassCb = null;
  private boolean compassRunning = false;

  private final float[] rotMatrix = new float[9];
  private final float[] orient = new float[3];
  private final float[] lastAccel = new float[3];
  private final float[] lastMag = new float[3];
  private boolean hasAccel = false;
  private boolean hasMag = false;
  private float smoothSin = 0f;
  private float smoothCos = 1f;
  private boolean hasSmooth = false;
  private long lastEmitAt = 0L;
  private float declinationDeg = 0f;
  private int lastAccuracy = SensorManager.SENSOR_STATUS_ACCURACY_HIGH;

  LocationCompassHelper(Activity activity) {
    this.activity = activity;
    this.sensorManager = (SensorManager) activity.getSystemService(Context.SENSOR_SERVICE);
    if (sensorManager != null) {
      rotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
      accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
      magSensor = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
    }
  }

  void updateDeclination(double lat, double lng) {
    try {
      GeomagneticField field = new GeomagneticField((float) lat, (float) lng, 0f, System.currentTimeMillis());
      declinationDeg = field.getDeclination();
    } catch (Exception ignored) {
      declinationDeg = 0f;
    }
  }

  void requestLocation(LocationCallback cb) {
    pendingLocationCb = cb;
    boolean fine = activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    boolean coarse = activity.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    if (!fine && !coarse) {
      activity.requestPermissions(
          new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION },
          REQ_LOCATION
      );
      return;
    }
    fetchLocationNow();
  }

  void onPermissionResult(int requestCode, int[] grantResults) {
    if (requestCode != REQ_LOCATION) return;
    boolean granted = false;
    if (grantResults != null) {
      for (int r : grantResults) {
        if (r == PackageManager.PERMISSION_GRANTED) {
          granted = true;
          break;
        }
      }
    }
    if (granted) {
      fetchLocationNow();
    } else {
      deliverLocationError("لم يتم منح إذن الموقع — يمكنك اختيار مدينتك يدويًا في أي وقت.");
    }
  }

  @SuppressWarnings("MissingPermission")
  private void fetchLocationNow() {
    final LocationManager lm = (LocationManager) activity.getSystemService(Context.LOCATION_SERVICE);
    if (lm == null) {
      deliverLocationError("خدمة الموقع غير متاحة على هذا الجهاز.");
      return;
    }

    // Check recent cached fix first (< 15 minutes old) for instant response!
    Location best = null;
    for (String p : new String[] { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER }) {
      try {
        Location cand = lm.getLastKnownLocation(p);
        if (cand != null && (best == null || cand.getTime() > best.getTime())) {
          best = cand;
        }
      } catch (Exception ignored) {}
    }

    long now = System.currentTimeMillis();
    if (best != null && now - best.getTime() < 15 * 60 * 1000L) {
      deliverLocationSuccess(best);
      return;
    }

    cancelLocationRequest(lm);

    final Location fallbackLast = best;
    activeListener = new LocationListener() {
      @Override
      public void onLocationChanged(Location location) {
        cancelLocationRequest(lm);
        deliverLocationSuccess(location);
      }
      @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
      @Override public void onProviderEnabled(String provider) {}
      @Override public void onProviderDisabled(String provider) {}
    };

    boolean requested = false;
    for (String p : new String[] { LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER }) {
      try {
        if (lm.isProviderEnabled(p)) {
          lm.requestLocationUpdates(p, 0L, 0f, activeListener, Looper.getMainLooper());
          requested = true;
        }
      } catch (Exception ignored) {}
    }

    if (!requested) {
      if (fallbackLast != null) {
        deliverLocationSuccess(fallbackLast);
      } else {
        deliverLocationError("يرجى تفعيل خدمة الموقع (GPS) على الهاتف ثم المحاولة مرة أخرى.");
      }
      return;
    }

    locationTimeout = new Runnable() {
      @Override
      public void run() {
        cancelLocationRequest(lm);
        if (fallbackLast != null) {
          deliverLocationSuccess(fallbackLast);
        } else {
          deliverLocationError("استغرق تحديد الموقع وقتًا أطول من المعتاد — تأكد من تفعيل GPS أو اختار مدينتك يدويًا.");
        }
      }
    };
    main.postDelayed(locationTimeout, 12000L);
  }

  @SuppressWarnings("MissingPermission")
  private void cancelLocationRequest(LocationManager lm) {
    if (locationTimeout != null) {
      main.removeCallbacks(locationTimeout);
      locationTimeout = null;
    }
    if (activeListener != null && lm != null) {
      try { lm.removeUpdates(activeListener); } catch (Exception ignored) {}
      activeListener = null;
    }
  }

  private void deliverLocationSuccess(final Location loc) {
    final LocationCallback cb = pendingLocationCb;
    pendingLocationCb = null;
    if (cb == null) return;
    final double lat = loc.getLatitude();
    final double lng = loc.getLongitude();
    updateDeclination(lat, lng);

    new Thread(new Runnable() {
      @Override
      public void run() {
        String label = "موقعك الحالي";
        try {
          if (Geocoder.isPresent()) {
            Geocoder geo = new Geocoder(activity, new Locale("ar"));
            List<Address> list = geo.getFromLocation(lat, lng, 1);
            if (list != null && !list.isEmpty()) {
              Address a = list.get(0);
              String city = a.getLocality();
              if (city == null || city.isEmpty()) city = a.getSubAdminArea();
              if (city == null || city.isEmpty()) city = a.getAdminArea();
              if (city != null && !city.trim().isEmpty()) label = city.trim();
            }
          }
        } catch (Exception ignored) {
          // 100% offline fallback label
        }
        try {
          JSONObject obj = new JSONObject();
          obj.put("ok", true);
          obj.put("lat", lat);
          obj.put("lng", lng);
          obj.put("label", label);
          cb.onResult(obj.toString());
        } catch (Exception ignored) {}
      }
    }, "sabil-geocode").start();
  }

  private void deliverLocationError(String msg) {
    LocationCallback cb = pendingLocationCb;
    pendingLocationCb = null;
    if (cb == null) return;
    try {
      JSONObject obj = new JSONObject();
      obj.put("ok", false);
      obj.put("error", msg);
      cb.onResult(obj.toString());
    } catch (Exception ignored) {}
  }

  /* ---- live magnetic compass ---- */

  private final SensorEventListener sensorListener = new SensorEventListener() {
    @Override
    public void onSensorChanged(SensorEvent event) {
      if (!compassRunning || compassCb == null) return;
      float azimuthDeg;
      if (event.sensor.getType() == Sensor.TYPE_ROTATION_VECTOR) {
        SensorManager.getRotationMatrixFromVector(rotMatrix, event.values);
        SensorManager.getOrientation(rotMatrix, orient);
        azimuthDeg = (float) Math.toDegrees(orient[0]);
      } else if (event.sensor.getType() == Sensor.TYPE_ACCELEROMETER) {
        System.arraycopy(event.values, 0, lastAccel, 0, 3);
        hasAccel = true;
        if (!hasMag) return;
        if (!SensorManager.getRotationMatrix(rotMatrix, null, lastAccel, lastMag)) return;
        SensorManager.getOrientation(rotMatrix, orient);
        azimuthDeg = (float) Math.toDegrees(orient[0]);
      } else if (event.sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) {
        System.arraycopy(event.values, 0, lastMag, 0, 3);
        hasMag = true;
        if (!hasAccel) return;
        if (!SensorManager.getRotationMatrix(rotMatrix, null, lastAccel, lastMag)) return;
        SensorManager.getOrientation(rotMatrix, orient);
        azimuthDeg = (float) Math.toDegrees(orient[0]);
      } else {
        return;
      }

      float trueHeading = ((azimuthDeg + declinationDeg) % 360f + 360f) % 360f;
      double rad = Math.toRadians(trueHeading);
      float s = (float) Math.sin(rad);
      float c = (float) Math.cos(rad);
      if (!hasSmooth) {
        smoothSin = s;
        smoothCos = c;
        hasSmooth = true;
      } else {
        float alpha = 0.22f;
        smoothSin = smoothSin + alpha * (s - smoothSin);
        smoothCos = smoothCos + alpha * (c - smoothCos);
      }
      float smoothed = (float) Math.toDegrees(Math.atan2(smoothSin, smoothCos));
      smoothed = ((smoothed % 360f) + 360f) % 360f;

      long now = System.currentTimeMillis();
      if (now - lastEmitAt >= 65L) {
        lastEmitAt = now;
        compassCb.onHeading(smoothed, lastAccuracy);
      }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
      if (sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD || sensor.getType() == Sensor.TYPE_ROTATION_VECTOR) {
        lastAccuracy = accuracy;
      }
    }
  };

  @SuppressWarnings("MissingPermission")
  void startCompass(CompassCallback cb) {
    if (sensorManager == null) return;
    stopCompass();
    if (declinationDeg == 0f) {
      boolean fine = activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
      boolean coarse = activity.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
      if (fine || coarse) {
        try {
          LocationManager lm = (LocationManager) activity.getSystemService(Context.LOCATION_SERVICE);
          if (lm != null) {
            Location cached = lm.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER);
            if (cached == null) cached = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if (cached != null) updateDeclination(cached.getLatitude(), cached.getLongitude());
          }
        } catch (Exception ignored) {}
      }
    }
    compassCb = cb;
    hasSmooth = false;
    hasAccel = false;
    hasMag = false;
    compassRunning = true;
    if (rotationSensor != null) {
      sensorManager.registerListener(sensorListener, rotationSensor, SensorManager.SENSOR_DELAY_UI);
    } else {
      if (accelSensor != null) {
        sensorManager.registerListener(sensorListener, accelSensor, SensorManager.SENSOR_DELAY_UI);
      }
      if (magSensor != null) {
        sensorManager.registerListener(sensorListener, magSensor, SensorManager.SENSOR_DELAY_UI);
      }
    }
  }

  void stopCompass() {
    compassRunning = false;
    compassCb = null;
    if (sensorManager != null) {
      try { sensorManager.unregisterListener(sensorListener); } catch (Exception ignored) {}
    }
  }

  void destroy() {
    stopCompass();
    LocationManager lm = (LocationManager) activity.getSystemService(Context.LOCATION_SERVICE);
    cancelLocationRequest(lm);
  }
}
