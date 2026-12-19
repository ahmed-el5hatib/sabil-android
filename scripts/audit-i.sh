#!/usr/bin/env bash
# Audit pass I (0.21.2): no system explainer over the reader, the marks list from
# the reading HUD, the book deep link, and the sources page.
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

# 1. Into the reader; give the page time to paint, then photograph what sits on top of it.
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 8
shot 01-reader.png

# 2. The marks button sits in the reading HUD next to ☆.
adb shell input tap $((W * 660 / 1000)) $((H * 134 / 1000))
sleep 2
shot 02-marks-guess.png

# 3. خروج has to be tappable from the first moment.
adb shell input tap $((W * 905 / 1000)) $((H * 89 / 1000))
sleep 3
shot 03-after-exit.png

# 4. The book deep link.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=library&book=qisas-anbiya'" > /dev/null 2>&1 || true
sleep 8
shot 04-book-deeplink.png

# 5. The sources page in settings.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=settings'" > /dev/null 2>&1 || true
sleep 6
for i in 1 2 3; do adb shell input swipe $((W / 2)) $((H * 85 / 100)) $((W / 2)) $((H * 15 / 100)) 250; sleep 1; done
sleep 2
shot 05-settings-sources.png

echo "done"
