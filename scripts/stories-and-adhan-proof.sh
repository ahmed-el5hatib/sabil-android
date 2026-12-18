#!/usr/bin/env bash
# Two live defects, one run, both proven on the device with the app closed:
#   1. قصص الأنبياء opens and a chapter renders.
#   2. An adhan scheduled by the app arrives, and its sound starts, after the
#      process has been killed and the screen locked.
#
# Queries are quoted for the device shell so an & survives into the app.
set -u

PACKAGE=app.sabil.mobile

shot() {
  adb exec-out screencap -p > "$1" || true
  echo "shot $1"
}

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}')
W=${SIZE%x*}
H=${SIZE#*x}
echo "screen ${W}x${H}"

# ---- 1. قصص الأنبياء -------------------------------------------------------
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=library&book=qisas-anbiya'" > /dev/null 2>&1 || true
sleep 8
shot 01-library-qisas.png

# The chapter list sits under the book header; open the first chapter.
adb shell input swipe $((W / 2)) $((H * 60 / 100)) $((W / 2)) $((H * 45 / 100)) 250
sleep 1
shot 02-library-chapters.png
adb shell input tap $((W / 2)) $((H * 42 / 100))
sleep 3
shot 03-chapter-open.png
adb shell input swipe $((W / 2)) $((H * 70 / 100)) $((W / 2)) $((H * 30 / 100)) 300
sleep 1
shot 04-chapter-text.png

# ---- 2. الأذان والتطبيق مقفول ----------------------------------------------
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'testalarm=60&testadhan=1'" > /dev/null 2>&1 || true
sleep 10
grep -a "test alarm scheduled" /dev/null 2>/dev/null || true
adb shell dumpsys alarm > alarms-before-kill.txt 2>&1
grep -a -E "sabil" alarms-before-kill.txt | head -40 > alarms-before-kill-grep.txt

adb shell input keyevent 3
sleep 2
adb shell am kill "$PACKAGE" > /dev/null 2>&1 || true
sleep 3
adb shell ps -A | grep -a "$PACKAGE" > ps-after-kill.txt 2>&1
if [ -s ps-after-kill.txt ]; then
  adb shell am kill "$PACKAGE" > /dev/null 2>&1 || true
  sleep 3
  adb shell ps -A | grep -a "$PACKAGE" > ps-after-kill.txt 2>&1
fi
echo "--- ps after kill (empty means gone) ---"
cat ps-after-kill.txt

adb shell input keyevent 26
sleep 80
adb shell input keyevent 224
sleep 1
adb shell cmd statusbar expand-notifications > /dev/null 2>&1 || true
sleep 2
shot 05-shade-after-adhan.png
adb shell dumpsys media_session > media-session.txt 2>&1
grep -a -B2 -A6 "app.sabil.mobile" media-session.txt | head -40 > media-session-grep.txt
adb shell dumpsys notification --noredact > notifications.txt 2>&1
grep -a -A6 "$PACKAGE" notifications.txt | head -40 > notifications-grep.txt
adb shell ps -A | grep -a "$PACKAGE" > ps-after-alarm.txt 2>&1
adb logcat -d -v time > logcat.txt 2>&1
grep -a -E "Sabil|AdhanService|ForegroundServiceStartNotAllowed|MediaSessionService" logcat.txt | tail -80 > logcat-grep.txt

echo "done"
