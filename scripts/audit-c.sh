#!/usr/bin/env bash
# Audit pass C: the new notification card in settings, and the mushaf tools that
# hold the verse marks.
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

# 1. Settings: top of the screen, then one screen down where the notification card sits.
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=settings'" > /dev/null 2>&1 || true
sleep 6
shot 01-settings-top.png
adb shell input swipe $((W / 2)) $((H * 72 / 100)) $((W / 2)) $((H * 40 / 100)) 300
sleep 2
shot 02-settings-mid.png
adb shell input swipe $((W / 2)) $((H * 72 / 100)) $((W / 2)) $((H * 40 / 100)) 300
sleep 2
shot 03-settings-mid2.png

# 2. Mushaf: the tools live off the text block, so tap the margins.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf'" > /dev/null 2>&1 || true
sleep 6
adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))
sleep 1
adb shell input tap $((W * 940 / 1000)) $((H * 500 / 1000))
sleep 2
shot 04-right-margin.png
adb shell input tap $((W * 60 / 1000)) $((H * 500 / 1000))
sleep 2
shot 05-left-margin.png
adb shell input swipe $((W / 2)) $((H * 80 / 100)) $((W / 2)) $((H * 45 / 100)) 300
sleep 2
shot 06-after-swipe.png

echo "done"
