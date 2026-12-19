#!/usr/bin/env bash
# Audit pass B:
#   1. Find the mushaf's paper mode, where the العلامات bar lives, after marking
#      a verse.
#   2. Photograph the new notification card in settings on the device.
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

# 1. Mushaf: mark a verse, then leave full screen for the paper view.
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf'" > /dev/null 2>&1 || true
sleep 6
adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))
sleep 1
adb shell input tap $((W / 2)) $((H * 45 / 100))
sleep 2
adb shell input tap $((W * 555 / 1000)) $((H * 947 / 1000))   # علامة
sleep 2
adb shell input tap $((W * 114 / 1000)) $((H * 947 / 1000))   # close the sheet
sleep 2
shot 01-marked.png
adb shell input tap $((W * 917 / 1000)) $((H * 134 / 1000))   # ورقي
sleep 3
shot 02-paper-mode.png
adb shell input swipe $((W / 2)) $((H * 75 / 100)) $((W / 2)) $((H * 25 / 100)) 300
sleep 2
shot 03-paper-scrolled.png

# 2. The notification card in settings.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=settings'" > /dev/null 2>&1 || true
sleep 6
adb shell input swipe $((W / 2)) $((H * 75 / 100)) $((W / 2)) $((H * 30 / 100)) 300
sleep 1
shot 04-settings-1.png
adb shell input swipe $((W / 2)) $((H * 75 / 100)) $((W / 2)) $((H * 30 / 100)) 300
sleep 1
shot 05-settings-2.png

echo "done"
