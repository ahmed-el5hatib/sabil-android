#!/usr/bin/env bash
# Audit pass J: bisect the blank screen across 0.21.0 / 0.21.1 / 0.21.2.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}')
W=${SIZE%x*}
H=${SIZE#*x}
echo "screen ${W}x${H}"

BASE=https://github.com/ahmed-el5hatib/sabil-android/releases/download
for v in 0.21.0 0.21.1 0.21.2; do
  curl -sSL "$BASE/v$v/Sabil-$v.apk" -o "/tmp/sabil-$v.apk" && echo "downloaded $v $(stat -c%s /tmp/sabil-$v.apk)"
done

try_version() {
  local v="$1" tag="$2"
  echo "===== $v ====="
  adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
  adb install -r "/tmp/sabil-$v.apk" || return 1
  adb logcat -c || true
  adb shell "am start -W -n $PACKAGE/.MainActivity" > /dev/null 2>&1 || true
  sleep 9
  shot "$tag-launch.png"
  echo "--- console / crashes ---"
  adb logcat -d 2>/dev/null | grep -iE "chromium|AndroidRuntime|FATAL|ReactNative" | tail -25 || true
  echo "--- process ---"
  adb shell pidof "$PACKAGE" || echo "not running"
}

try_version 0.21.0 01-v0210
try_version 0.21.1 02-v0211
try_version 0.21.2 03-v0212

echo "done"
