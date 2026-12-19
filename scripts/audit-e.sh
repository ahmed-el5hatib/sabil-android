#!/usr/bin/env bash
# Audit pass E: a verse mark has to survive the app being killed and reopened.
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

# Android's own immersive notice sits over the top of the reader; dismiss it first.
open_mushaf() {
  adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2'" > /dev/null 2>&1 || true
  sleep 6
  adb shell input tap $((W * 776 / 1000)) $((H * 294 / 1000))   # GOT IT
  sleep 1
}

open_mushaf
shot 01-page.png

# Tap a verse line to raise its options sheet.
adb shell input tap $((W * 350 / 1000)) $((H * 450 / 1000))
sleep 2
shot 02-sheet.png

# علامة, then close the sheet.
adb shell input tap $((W * 220 / 1000)) $((H * 945 / 1000))
sleep 1
shot 03-marked.png
adb shell input tap $((W * 107 / 1000)) $((H * 945 / 1000))
sleep 1
shot 04-sheet-closed.png

# What the app wrote to disk.
adb shell "run-as $PACKAGE ls -R /data/data/$PACKAGE/app_webview/Default/Local\\ Storage" 2>&1 | head -20 || true
adb shell "run-as $PACKAGE sh -c 'strings /data/data/$PACKAGE/app_webview/Default/Local\\ Storage/leveldb/* 2>/dev/null | grep -i -m5 -e versemark -e bookmarks'" 2>&1 | head -20 || true

# Kill the process outright, then come back to the same page.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 3
open_mushaf
shot 05-reopened.png

adb shell input tap $((W * 350 / 1000)) $((H * 450 / 1000))
sleep 2
shot 06-sheet-after-restart.png

echo "done"
