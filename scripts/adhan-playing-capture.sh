#!/usr/bin/env bash
# Catch the adhan while it plays: a full muezzin recording runs for minutes, so
# poll the audio state and photograph the first moment the app owns a player.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'testalarm=45&testadhan=1'" > /dev/null 2>&1 || true
sleep 10
adb shell input keyevent 3
sleep 2
adb shell am kill "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell ps -A | grep -a "$PACKAGE" > ps-after-kill.txt 2>&1
echo "--- ps after kill (empty means gone) ---"
cat ps-after-kill.txt
adb shell input keyevent 26

hit=0
for i in $(seq 1 45); do
  adb shell dumpsys audio > audio-now.txt 2>&1
  if grep -aq "app.sabil.mobile" audio-now.txt; then
    cp audio-now.txt audio-hit.txt
    hit=1
    echo "adhan audible at poll $i"
    break
  fi
  sleep 2
done
echo "hit=$hit"

adb shell input keyevent 224
sleep 1
adb shell dumpsys media_session > media-at-fire.txt 2>&1
adb shell dumpsys notification --noredact > notifications-at-fire.txt 2>&1
shot 01-at-fire.png
adb shell cmd statusbar expand-notifications > /dev/null 2>&1 || true
sleep 1
shot 02-shade.png
adb shell ps -A | grep -a "$PACKAGE" > ps-after-alarm.txt 2>&1
adb logcat -d -v time > logcat.txt 2>&1
grep -a -iE "AdhanService|ALARM_MANAGER_ALARM_CLOCK|PLAY_ADHAN" logcat.txt | tail -20 > logcat-grep.txt
echo "done"
