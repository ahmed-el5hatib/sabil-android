#!/usr/bin/env bash
# Audit pass H (0.21.0): the reading view opens without the system's full-screen
# explainer, the book deep link lands on the book, and the sources page is clean.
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

# 1. Straight into the reading view, and photograph it at once: the system's
#    «Viewing full screen» explainer used to sit over the top third here.
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 3
shot 01-mushaf-immediate.png
sleep 3
shot 02-mushaf-later.png

# 2. The marks button lives in the reading HUD.
adb shell input tap $((W * 630 / 1000)) $((H * 200 / 1000))
sleep 2
shot 03-marks-tap-a.png

# 3. The book deep link.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=library&book=qisas-anbiya'" > /dev/null 2>&1 || true
sleep 7
shot 04-book-deeplink.png

# 4. The sources page in settings.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=settings'" > /dev/null 2>&1 || true
sleep 6
adb shell input swipe $((W / 2)) $((H * 85 / 100)) $((W / 2)) $((H * 15 / 100)) 250
sleep 1
adb shell input swipe $((W / 2)) $((H * 85 / 100)) $((W / 2)) $((H * 15 / 100)) 250
sleep 1
adb shell input swipe $((W / 2)) $((H * 85 / 100)) $((W / 2)) $((H * 15 / 100)) 250
sleep 2
shot 05-settings-sources.png

echo "done"
