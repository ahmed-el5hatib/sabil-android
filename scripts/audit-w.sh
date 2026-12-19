#!/usr/bin/env bash
# Audit pass W (0.21.5 = قبل إصلاح لزقة العلامة): صور مرجعية لصفحات فيها علامات وقف كتير.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
for p in 3 4 5; do
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=$p&full=1'" > /dev/null 2>&1 || true
  sleep 8
  shot "page$p.png"
done
echo done
