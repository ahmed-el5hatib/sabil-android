#!/usr/bin/env bash
# Audit pass Q (0.21.5): علامات الوقف بعد re-pin الكور v0.47.0.
# الإحداثيات من صورة 0.21.4 (1080x2340): ⋮ 347 · ☆ 851 · العلامات 691 (y=310) · خروج 972 (y=182)
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 9
shot 01-waqf-on.png

# لوحة إعدادات المصحف من ⋮.
adb shell input tap 347 310
sleep 2
shot 02-settings.png

# نجيب صف «التشكيل» اللي تحت صف الورق.
adb shell input swipe 540 700 540 320 500
sleep 2
shot 03-settings-scrolled.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -10 || true

echo "done"
