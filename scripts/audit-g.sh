#!/usr/bin/env bash
# Audit pass G: the mushaf's العلامات list, reached by leaving the reading overlay.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}')
W=${SIZE%x*}
H=${SIZE#*x}
echo "screen ${W}x${H}"

SHEET_Y=$((H * 945 / 1000))
MARK_X=$((W * 492 / 1000))
CLOSE_X=$((W * 107 / 1000))

# 1. Mark البقرة ٢ from the reading overlay.
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 7
adb shell input tap $((W * 350 / 1000)) $((H * 450 / 1000))
sleep 2
adb shell input tap "$MARK_X" "$SHEET_Y"
sleep 1
adb shell input tap "$CLOSE_X" "$SHEET_Y"
sleep 1
shot 01-marked.png

# 2. Leave the overlay: the page behind it carries the bar with العلامات.
adb shell input tap $((W * 905 / 1000)) $((H * 89 / 1000))
sleep 3
shot 02-page-with-bar.png

# 3. The bar's button row, right to left: السور، الأجزاء، الصفحات، العلامات، تدبّراتي.
adb shell input tap $((W * 490 / 1000)) $((H * 130 / 1000))
sleep 2
shot 03-after-marks-tap.png

echo "done"
