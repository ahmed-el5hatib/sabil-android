#!/usr/bin/env bash
# Does anything actually reach the system, or does the whole schedule live in
# the running app? This pass records what AlarmManager holds while the app is
# open, what it still holds after the process is killed, whether exact alarms
# and battery exemptions are granted, and what a cold receiver does when the
# screen is locked.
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

# 1. Open the adhan screen so the app pushes its schedule to native.
adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "tab=salati&sub=adhan" > /dev/null 2>&1 || true
sleep 15
shot 01-app-open.png

# 2. What AlarmManager holds while the app is alive.
adb shell dumpsys alarm > alarms-live.txt 2>&1
grep -a -E "sabil|ADHAN_ALARM" alarms-live.txt | head -60 > alarms-live-grep.txt

# 3. The two permissions that decide whether a closed app can be woken.
adb shell cmd appops get "$PACKAGE" SCHEDULE_EXACT_ALARM > appops-exact-alarm.txt 2>&1
adb shell dumpsys deviceidle whitelist > deviceidle.txt 2>&1
grep -a "$PACKAGE" deviceidle.txt > deviceidle-sabil.txt 2>&1

# 4. Kill the process the way a swipe from recents does (not force-stop, which
#    would cancel the alarms itself and prove nothing).
adb shell input keyevent 26
sleep 2
adb shell am kill "$PACKAGE" > /dev/null 2>&1 || true
sleep 3
adb shell dumpsys alarm > alarms-after-kill.txt 2>&1
grep -a -E "sabil|ADHAN_ALARM" alarms-after-kill.txt | head -60 > alarms-after-kill-grep.txt
adb shell ps -A | grep -a "$PACKAGE" > ps-after-kill.txt 2>&1

# 5. Now let a real alarm fire while the app is dead and the screen is locked.
adb shell am broadcast -a app.sabil.mobile.ADHAN_ALARM -n "$PACKAGE/.AdhanReceiver" \
  --es kind adhan --es prayer fajr --es dayKey test-day \
  --es title "الأذان الآن" --es body "اختبار أذان والتطبيق مقفول" \
  --es sound takbir --ei id 7777 > broadcast.txt 2>&1
sleep 8
adb shell input keyevent 224
sleep 2
shot 02-lock-after-broadcast.png
adb shell input keyevent 82
sleep 2
shot 03-lock-unlocked.png

# 6. What the system said while it happened.
adb logcat -d -v time > logcat.txt 2>&1
grep -a -E "SabilAdhan|ForegroundServiceStartNotAllowed|AdhanService|sabil.mobile|NotificationService" logcat.txt | tail -120 > logcat-grep.txt

echo "done"
