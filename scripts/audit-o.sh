#!/usr/bin/env bash
# Audit pass O (0.21.4): does the reading view fill the screen (no black band above the HUD)?
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}')
W=${SIZE%x*}
H=${SIZE#*x}
echo "screen ${W}x${H}"
echo "--- density ---"; adb shell wm density | tr -d '\r'
echo "--- cutout ---"; adb shell dumpsys window displays 2>/dev/null | grep -iE "cutout|DisplayFrames" | head -12

sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 9
shot 01-reader.png

echo "--- cutout in full mode ---"; adb shell dumpsys window 2>/dev/null | grep -iE "layoutInDisplayCutout|mCutout|insetsSource" | head -12

# خروج بمفتاح الرجوع (نفس مسار onBackPressed) بدل إحداثيات ممكن تتغير مع التخطيط الجديد.
adb shell input keyevent 4
sleep 3
shot 02-after-back.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -10 || true

echo "done"
