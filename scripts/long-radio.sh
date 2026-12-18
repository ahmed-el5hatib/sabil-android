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
sleep 25

# Start the station, and refuse to measure silence: if no session appears after
# a few tries, say so and stop instead of reporting twenty minutes of nothing.
started=0
for attempt in 1 2 3 4; do
  adb shell input tap 556 1113 || true
  sleep 10
  if adb shell dumpsys media_session | grep -q "app.sabil.mobile"; then
    started=1; echo "station started on attempt $attempt"; break
  fi
  adb shell input tap 556 1180 || true
  sleep 8
  if adb shell dumpsys media_session | grep -q "app.sabil.mobile"; then
    started=1; echo "station started on attempt $attempt (second point)"; break
  fi
  echo "attempt $attempt did not start a session"
done
if [ "$started" -ne 1 ]; then
  echo "NO SESSION STARTED: the twenty-minute measurement was not run"
  adb exec-out screencap -p > not-started.png || true
  adb logcat -d > logcat.txt || true
  exit 0
fi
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
