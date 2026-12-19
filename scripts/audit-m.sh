#!/usr/bin/env bash
# Audit pass M (0.21.3): why does the العلامات button in the reading HUD not open?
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

# Three heights across the button row, then the ⋮ control as a known-working control.
adb shell input tap $((W * 663 / 1000)) $((H * 70 / 1000))
sleep 2
shot 02-marks-y70.png
adb shell input tap $((W * 663 / 1000)) $((H * 76 / 1000))
sleep 2
shot 03-marks-y76.png
adb shell input tap $((W * 663 / 1000)) $((H * 83 / 1000))
sleep 2
shot 04-marks-y83.png
adb shell input tap $((W * 316 / 1000)) $((H * 76 / 1000))
sleep 2
shot 05-gear.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL|Uncaught" | tail -20 || true

echo "done"
