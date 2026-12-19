#!/usr/bin/env bash
# Audit pass Z3 (0.22.6): كارت الخطوط في الإعدادات + صفحة ٥٨٤ + عرض ٣٦٠.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
launch() { adb shell am force-stop "$PACKAGE" > /dev/null 2>&1; sleep 1; adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true; }
adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

launch 'tab=mushaf&page=3&full=1&settings=1'
sleep 16; shot w1-settings.png

launch 'tab=mushaf&page=584&full=1'
sleep 16; shot w2-page584.png

adb shell wm size 360x780 > /dev/null 2>&1 || true
adb shell wm density 160 > /dev/null 2>&1 || true
sleep 2
launch 'tab=mushaf&page=3&full=1'
sleep 12; shot w3-narrow.png
adb shell wm size reset > /dev/null 2>&1 || true
adb shell wm density reset > /dev/null 2>&1 || true
echo done
