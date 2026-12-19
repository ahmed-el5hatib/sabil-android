#!/usr/bin/env bash
# Audit pass R (0.21.5): علامات الوقف بتفضل ظاهرة لما التشكيل يتقفل.
# الإحداثيات من صورة 0.21.5 (1080x2340):
#   ⋮ 347,310 · «من غير حركات» 495,712 · «اقفل» 115,385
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
shot 01-tashkeel-on.png

adb shell input tap 347 310
sleep 2
adb shell input tap 495 712
sleep 2
shot 02-sheet-tashkeel-off.png

adb shell input tap 115 385
sleep 3
shot 03-page-no-tashkeel.png

# تشغيل التشكيل تاني للتأكد إن الصفحة بترجع زي الأول.
adb shell input tap 347 310
sleep 2
adb shell input tap 752 712
sleep 2
adb shell input tap 115 385
sleep 3
shot 04-page-tashkeel-back.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -10 || true

echo "done"
