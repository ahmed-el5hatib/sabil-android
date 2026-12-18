#!/usr/bin/env bash
# Prove the two halves with the app dead and the phone locked: a reminder that
# arrives, and an adhan whose sound actually starts. Both are scheduled through
# AlarmManager by the app, then the process is killed and the screen is locked
# before they come due.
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

# 1. Schedule a real adhan 60 seconds out through the app's own path.
adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "testalarm=60&testadhan=1" > /dev/null 2>&1 || true
sleep 10
shot 01-app-open.png
adb shell dumpsys alarm > alarms-before-kill.txt 2>&1
grep -a -E "sabil" alarms-before-kill.txt | head -40 > alarms-before-kill-grep.txt
adb shell cmd appops get "$PACKAGE" SCHEDULE_EXACT_ALARM > appops-exact-alarm.txt 2>&1

# 2. Close the app and confirm the process is gone.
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
echo "--- ps after kill (empty means the process is gone) ---"
cat ps-after-kill.txt
adb shell dumpsys alarm > alarms-after-kill.txt 2>&1
grep -a -E "sabil" alarms-after-kill.txt | head -40 > alarms-after-kill-grep.txt

# 3. Lock the phone and let the alarm come due with nothing running.
adb shell input keyevent 26
sleep 75
adb shell input keyevent 224
sleep 1

# 4. What the phone did: the shade, the media session, the notification list.
adb shell cmd statusbar expand-notifications > /dev/null 2>&1 || true
sleep 2
shot 02-shade-after-alarm.png
adb shell dumpsys media_session > media-session.txt 2>&1
grep -a -E "sabil|SabilPlayback|state=" media-session.txt | head -30 > media-session-grep.txt
adb shell dumpsys notification --noredact > notifications.txt 2>&1
grep -a -A4 "$PACKAGE" notifications.txt | head -40 > notifications-grep.txt
adb shell ps -A | grep -a "$PACKAGE" > ps-after-alarm.txt 2>&1
cat ps-after-alarm.txt
adb logcat -d -v time > logcat.txt 2>&1
grep -a -E "SabilAdhan|AdhanService|ForegroundServiceStartNotAllowed|MediaSession" logcat.txt | tail -60 > logcat-grep.txt

echo "done"
