#!/usr/bin/env bash
# Audit pass L (0.21.3): reader without the system explainer and with its whole HUD,
# the marks list from that HUD, and the exit control.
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

sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 9
shot 01-reader.png

# العلامات in the HUD row, read off the 0.21.2 capture.
adb shell input tap $((W * 663 / 1000)) $((H * 76 / 1000))
sleep 2
shot 02-marks.png

# خروج.
adb shell input tap $((W * 905 / 1000)) $((H * 89 / 1000))
sleep 3
shot 03-after-exit.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -10 || true

echo "done"
