#!/usr/bin/env bash
# Audit pass U (0.21.5): شكل لوحة الآية جوه وضع القراءة الكامل — عشان نقرا إحداثيات زر «علامة».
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

# المس آية في وسط الصفحة.
adb shell input tap 540 800
sleep 3
shot 02-ayah-sheet.png
adb shell input tap 540 1200
sleep 2
shot 03-ayah-sheet-2.png
echo "done"
