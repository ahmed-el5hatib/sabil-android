#!/usr/bin/env bash
# Audit pass Z (0.22.3): عرض الصفحة يدخل الشاشة، وكارت الخطوط.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
launch() { adb shell am force-stop "$PACKAGE" > /dev/null 2>&1; sleep 1; adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true; }
adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

launch 'tab=mushaf&page=3&full=1'
sleep 14; shot z1-page3.png
# الهيدر بيختفي في ملء الشاشة: ضغطة في النص بتطلّعه، وبعدها زر الإعدادات.
adb shell input tap 364 800 || true
sleep 1
adb shell input tap 228 207 || true
sleep 3; shot z2-settings.png
adb shell input keyevent KEYCODE_BACK || true
sleep 1

launch 'tab=mushaf&page=584&full=1'
sleep 14; shot z3-page584.png

adb shell wm size 360x780 > /dev/null 2>&1 || true
adb shell wm density 160 > /dev/null 2>&1 || true
sleep 2
launch 'tab=mushaf&page=3&full=1'
sleep 12; shot z4-narrow.png
adb shell wm size reset > /dev/null 2>&1 || true
adb shell wm density reset > /dev/null 2>&1 || true
echo done
