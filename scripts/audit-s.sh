#!/usr/bin/env bash
# Audit pass S (0.21.5): صورة نضيفة للتشكيل المقفول وعلامات الوقف ظاهرة.
# (الفحص اللي قبله اتلخبط لأن إشعار الأذان ظهر فوق الشاشة — بنقفل الإشعارات المنبثقة.)
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb shell settings put global zen_mode 1 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 9
shot 01-tashkeel-on.png

# ⋮ → «من غير حركات» → «اقفل»
adb shell input tap 347 310
sleep 2
adb shell input tap 495 712
sleep 2
adb shell input tap 115 385
sleep 3
shot 02-page-no-tashkeel.png

# رجوع التشكيل: ⋮ → «بالحركات» → «اقفل»
adb shell input tap 347 310
sleep 2
adb shell input tap 752 712
sleep 2
adb shell input tap 115 385
sleep 3
shot 03-page-tashkeel-back.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -10 || true

echo "done"
