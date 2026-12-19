#!/usr/bin/env bash
# Audit pass K (0.21.2): the reader without the system explainer, and the marks list
# from the reading HUD.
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

# Let the emulator settle before the first launch; a cold frame here has fooled us before.
sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 6
shot 01-reader-6s.png
sleep 8
shot 02-reader-14s.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -15 || true

# The marks button sits next to ☆ in the reading HUD.
adb shell input tap $((W * 660 / 1000)) $((H * 134 / 1000))
sleep 2
shot 03-marks-a.png
adb shell input tap $((W * 590 / 1000)) $((H * 134 / 1000))
sleep 2
shot 04-marks-b.png

# خروج must be tappable from the first moment.
adb shell input tap $((W * 905 / 1000)) $((H * 89 / 1000))
sleep 3
shot 05-after-exit.png

echo "done"
