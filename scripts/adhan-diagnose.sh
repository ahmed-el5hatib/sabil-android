#!/usr/bin/env bash
# The adhan service starts but the sound has never been seen playing. This pass
# schedules a real adhan, kills the app, and then records everything the adhan
# path logs plus the audio state, so the failure (if any) is named instead of
# guessed.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'testalarm=40&testadhan=1'" > /dev/null 2>&1 || true
sleep 10
adb shell input keyevent 3
sleep 2
adb shell am kill "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell ps -A | grep -a "$PACKAGE" > ps-after-kill.txt 2>&1
echo "--- ps after kill (empty means gone) ---"
cat ps-after-kill.txt
adb shell input keyevent 26

# Watch the audio service and the adhan's own log for a minute after it is due.
sleep 45
adb shell dumpsys audio > audio-1.txt 2>&1
adb logcat -d -v time > logcat-part1.txt 2>&1
sleep 8
adb shell dumpsys audio > audio-2.txt 2>&1
adb shell input keyevent 224
sleep 1
shot 01-after-adhan.png
adb shell cmd statusbar expand-notifications > /dev/null 2>&1 || true
sleep 1
shot 02-shade.png
adb shell dumpsys notification --noredact > notifications.txt 2>&1
adb shell ps -A | grep -a "$PACKAGE" > ps-after-alarm.txt 2>&1
adb logcat -d -v time > logcat.txt 2>&1
grep -a -E "SabilAdhan|AdhanService|ALARM_MANAGER_ALARM_CLOCK" logcat.txt | tail -40 > logcat-grep.txt
echo "=== adhan log lines ==="
grep -a "SabilAdhan" logcat.txt | tail -20
echo "=== audio players with the app uid ==="
grep -a "10141" audio-1.txt | head -5
grep -a "10141" audio-2.txt | head -5
echo "done"
