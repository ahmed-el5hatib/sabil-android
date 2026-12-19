#!/usr/bin/env bash
# Audit pass D: leave the fullscreen reader so the mushaf bar (with العلامات) shows.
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

adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2'" > /dev/null 2>&1 || true
sleep 7
shot 01-fullscreen.png

# خروج sits in the top bar of the reading overlay, top-right.
adb shell input tap $((W * 905 / 1000)) $((H * 89 / 1000))
sleep 2
shot 02-after-exit.png

# Pull the page down a little in case the bar scrolls above the fold.
adb shell input swipe $((W / 2)) $((H * 30 / 100)) $((W / 2)) $((H * 60 / 100)) 250
sleep 2
shot 03-scrolled.png

echo "done"
