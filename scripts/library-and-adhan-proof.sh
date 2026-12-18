#!/usr/bin/env bash
# 1. Photograph the library so the قصص الأنبياء chip can be located exactly.
# 2. Prove the adhan path with the app dead: schedule it through the app, kill
#    the process, lock the screen, and look at what arrived.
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

# ---- 1. the library screen -------------------------------------------------
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=library'" > /dev/null 2>&1 || true
sleep 8
shot 01-library.png
adb shell input swipe $((540)) $((1500)) $((540)) $((900)) 250
sleep 1
shot 02-library-scrolled.png

# ---- 2. adhan from a cold start -------------------------------------------
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'testalarm=60&testadhan=1'" > /dev/null 2>&1 || true
sleep 10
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
shot 03-shade-after-adhan.png
adb shell dumpsys media_session > media-session.txt 2>&1
grep -a -B3 -A8 "app.sabil.mobile" media-session.txt | head -50 > media-session-grep.txt
adb shell dumpsys notification --noredact > notifications.txt 2>&1
grep -a -A6 "$PACKAGE" notifications.txt | head -40 > notifications-grep.txt
adb shell ps -A | grep -a "$PACKAGE" > ps-after-alarm.txt 2>&1
adb logcat -d -v time > logcat.txt 2>&1
grep -a -E "Sabil|AdhanService|ForegroundServiceStartNotAllowed" logcat.txt | tail -80 > logcat-grep.txt

echo "done"
