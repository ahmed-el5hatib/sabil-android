#!/usr/bin/env bash
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
}
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
adb logcat -c > /dev/null 2>&1 || true
sleep 3
for p in 585 600 208 100; do
  open "tab=mushaf&page=$p"; sleep 26
  shot "p$p.png"
done
adb logcat -d -s Sabil > passes.txt 2>&1 || fail "logcat"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
