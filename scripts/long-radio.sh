#!/usr/bin/env bash
# A live station for twenty minutes, watched every two minutes, to see whether
# the player dies late and whether it is the service being killed rather than the
# stream failing.
set -u
PACKAGE=app.sabil.mobile

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "tab=radio" > /dev/null 2>&1 || true
sleep 16
adb shell input tap 556 1113 || true
sleep 12
adb shell input keyevent KEYCODE_HOME || true

for i in $(seq 0 10); do
  adb shell dumpsys media_session > "long-${i}.txt" || true
  adb shell pidof "$PACKAGE" > "pid-${i}.txt" || true
  adb shell dumpsys activity services "$PACKAGE" > "svc-${i}.txt" || true
  adb exec-out screencap -p > "long-${i}.png" || true
  sleep 120
done

adb logcat -d > logcat.txt || true
grep -iE "am_kill|lowmemorykiller|Killing|Sabil|MediaPlayer|AudioFocus|ANR" logcat.txt | tail -400 > app-log.txt || true
ls -l ./*.txt | head -40
