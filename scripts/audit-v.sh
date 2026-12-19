#!/usr/bin/env bash
# Audit pass V (0.21.5): علامة آية في القائمة تودّي لصفحتها وتختار الآية (كور v0.45.0).
# إحداثيات من صورة 0.21.5: آية (540,800) · أزرار اللوحة y=2023: × 132 · بطاقة 264 · نسخ 430 · علامة 595 · تدبّر 761 · تفسير 926
# العلامات في الهيدر 691,310 · أول مدخل في اللوحة ~ (540,2096)
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 9
shot 01-reader.png

adb shell input tap 540 800
sleep 3
adb shell input tap 595 2023
sleep 3
shot 02-marked.png
adb shell input tap 132 2023
sleep 2
shot 03-sheet-closed.png

adb shell input tap 691 310
sleep 3
shot 04-marks-panel.png

adb shell input tap 540 2096
sleep 3
shot 05-after-entry.png
adb shell input tap 540 2160
sleep 3
shot 06-fallback.png
echo "done"
