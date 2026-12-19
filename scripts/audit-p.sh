#!/usr/bin/env bash
# Audit pass P (0.22.10): ٨ صفحات من خطوط مختلفة — محمّل الصفحات الجديد لكل الخطوط.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
launch() { adb shell am force-stop "$PACKAGE" > /dev/null 2>&1; sleep 1; adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true; }
adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

for p in 1 50 100 200 300 400 500 604; do
  launch "tab=mushaf&page=$p&full=1"
  sleep 11
  shot "p$p.png"
done
echo done
