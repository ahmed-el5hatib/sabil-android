#!/usr/bin/env bash
# Final proof for two defects:
#   1. قصص الأنبياء opens on the phone and a chapter renders.
#   2. An adhan scheduled by the app fires with the process dead, sound included.
#
# The adhan part starts from a force-stopped app so the diagnostic query is read
# on a real cold load; the library part is tapped the way a person taps.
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
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=library'" > /dev/null 2>&1 || true
sleep 8
shot 01-library.png

# The قصص الأنبياء chip, measured from the previous pass.
adb shell input tap $((W * 275 / 1000)) $((H * 394 / 1000))
sleep 4
shot 02-qisas-book.png

# First chapter in the list.
adb shell input tap $((W * 500 / 1000)) $((H * 620 / 1000))
sleep 4
shot 03-chapter.png
adb shell input swipe $((W / 2)) $((H * 72 / 100)) $((W / 2)) $((H * 30 / 100)) 300
sleep 1
shot 04-chapter-scrolled.png

# ---- 2. الأذان والتطبيق مقفول ----------------------------------------------
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'testalarm=60&testadhan=1'" > /dev/null 2>&1 || true
sleep 12
shot 05-adhan-scheduled.png
adb shell dumpsys alarm > alarms-before-kill.txt 2>&1
grep -a -E "sabil" alarms-before-kill.txt | head -40 > alarms-before-kill-grep.txt
grep -a -i -c "alarmclock" alarms-before-kill.txt > alarmclock-count.txt 2>&1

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
shot 06-shade-after-adhan.png
adb shell dumpsys media_session > media-session.txt 2>&1
grep -a -B3 -A8 "app.sabil.mobile" media-session.txt | head -50 > media-session-grep.txt
adb shell dumpsys notification --noredact > notifications.txt 2>&1
grep -a -A6 "$PACKAGE" notifications.txt | head -40 > notifications-grep.txt
adb shell ps -A | grep -a "$PACKAGE" > ps-after-alarm.txt 2>&1
adb logcat -d -v time > logcat.txt 2>&1
grep -a -E "Sabil|AdhanService|ForegroundServiceStartNotAllowed|MediaSessionService|AudioService" logcat.txt | tail -80 > logcat-grep.txt

echo "done"
