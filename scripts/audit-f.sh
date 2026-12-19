#!/usr/bin/env bash
# Audit pass F: does a verse mark survive the app being killed and reopened,
# and does the verse sheet still point at the verse under the finger afterwards?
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

# The reader opens on its own; the system's immersive notice covers the top of it
# but does not swallow taps lower down, so nothing needs dismissing.
open_mushaf() {
  adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2'" > /dev/null 2>&1 || true
  sleep 6
}

# Sheet buttons, read off 06-sheet-after-restart.png: × نسخ بطاقة ☆علامة تدبّر تفسير
SHEET_Y=$((H * 945 / 1000))
MARK_X=$((W * 492 / 1000))
CLOSE_X=$((W * 107 / 1000))

open_mushaf
adb shell input tap $((W * 350 / 1000)) $((H * 450 / 1000))
sleep 2
shot 01-sheet.png

adb shell input tap "$MARK_X" "$SHEET_Y"
sleep 1
shot 02-marked.png
adb shell input tap "$CLOSE_X" "$SHEET_Y"
sleep 1
shot 03-closed.png

# What the app wrote down.
adb shell "run-as $PACKAGE sh -c 'strings /data/data/$PACKAGE/app_webview/Default/Local\\ Storage/leveldb/* 2>/dev/null | grep -m6 -i -e versemark -e bookmarks'" 2>&1 | head -12 || true

adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 3
open_mushaf
shot 04-reopened.png

adb shell input tap $((W * 350 / 1000)) $((H * 450 / 1000))
sleep 2
shot 05-sheet-after-restart.png
adb shell input tap "$CLOSE_X" "$SHEET_Y"
sleep 1

# A second, different verse, to check the sheet still names the verse under the finger.
adb shell input tap $((W * 450 / 1000)) $((H * 620 / 1000))
sleep 2
shot 06-second-verse.png

echo "done"
