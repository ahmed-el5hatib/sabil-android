#!/usr/bin/env bash
# Audit pass Z4 (0.22.9): لوحة العلامات فوق شريط التحكم في ملء الشاشة.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
launch() { adb shell am force-stop "$PACKAGE" > /dev/null 2>&1; sleep 1; adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true; }
adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

launch 'tab=mushaf&page=3&full=1&marks=1'
sleep 16; shot v1-marks.png
launch 'tab=mushaf&page=3&full=1'
sleep 14; shot v2-page3.png
echo done
