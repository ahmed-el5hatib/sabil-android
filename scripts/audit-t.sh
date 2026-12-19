#!/usr/bin/env bash
# Audit pass T (0.21.5): جولة على كل الشاشات بعد قفزة الكور من v0.44.0 لـ v0.47.0.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

i=1
for tab in home salati mushaf radio ibtihalat lessons recitations wird adhkar playlists khatma duas library downloads; do
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=$tab'" > /dev/null 2>&1 || true
  sleep 6
  shot "$(printf '%02d' $i)-$tab.png"
  i=$((i+1))
done

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -15 || true

echo "done"
