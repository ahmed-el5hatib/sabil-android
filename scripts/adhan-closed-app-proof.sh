#!/usr/bin/env bash
# The claim to prove: a reminder scheduled by the app arrives while the app is
# dead and the phone is locked. This schedules a real AlarmManager alarm 90
# seconds out through the app's own path, kills the process the way a swipe
# from recents does, locks the screen, and photographs what arrives.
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

# 1. Schedule a real reminder 90 seconds out, and note what the app thinks it may do.
adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "testalarm=90" > /dev/null 2>&1 || true
sleep 8
shot 01-app-open.png
adb shell dumpsys alarm > alarms-before-kill.txt 2>&1
grep -a -E "sabil" alarms-before-kill.txt | head -40 > alarms-before-kill-grep.txt
adb shell cmd appops get "$PACKAGE" SCHEDULE_EXACT_ALARM > appops-exact-alarm.txt 2>&1

# 2. Close the app the way a person does, then make sure the process is really gone.
adb shell input keyevent 3
sleep 2
adb shell am kill "$PACKAGE" > /dev/null 2>&1 || true
sleep 3
adb shell ps -A | grep -a "$PACKAGE" > ps-after-kill.txt 2>&1
if [ -s ps-after-kill.txt ]; then
  echo "process still alive after am kill, trying again"
  adb shell am kill "$PACKAGE" > /dev/null 2>&1 || true
  sleep 3
  adb shell ps -A | grep -a "$PACKAGE" > ps-after-kill.txt 2>&1
fi
echo "--- ps after kill ---"
cat ps-after-kill.txt
adb shell dumpsys alarm > alarms-after-kill.txt 2>&1
grep -a -E "sabil" alarms-after-kill.txt | head -40 > alarms-after-kill-grep.txt

# 3. Lock the phone and wait for the alarm to come due.
adb shell input keyevent 26
sleep 100
adb shell input keyevent 224
sleep 2
shot 02-lock-screen.png
adb shell dumpsys notification --noredact > notifications.txt 2>&1
grep -a -A6 "$PACKAGE" notifications.txt | head -40 > notifications-grep.txt
adb logcat -d -v time > logcat.txt 2>&1
grep -a -E "SabilAdhan|AdhanService|ForegroundServiceStartNotAllowed|NotificationService.*sabil|sabil.mobile.*notif" logcat.txt | tail -80 > logcat-grep.txt
echo "--- ps after the alarm ---"
adb shell ps -A | grep -a "$PACKAGE" > ps-after-alarm.txt 2>&1
cat ps-after-alarm.txt

echo "done"
