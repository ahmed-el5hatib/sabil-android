#!/usr/bin/env bash
# الصفحتان اللي المستخدم هيبصلهم: ١٠٠ و٦٠٤ على ١٠٠٪ (تركيب نضيف، التكبير ١٠٠).
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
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
sleep 3
open "tab=mushaf&page=100"; sleep 26
shot 20-p100-clean.png
open "tab=mushaf&page=604"; sleep 24
shot 21-p604-clean.png
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
