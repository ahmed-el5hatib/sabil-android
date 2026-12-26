#!/usr/bin/env bash
# تكبير الخط في قارئ المصحف على 0.22.25: ⋮ ← «+» أربع مرات ← لقطة.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
sleep 3
adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
sleep 1
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=100'" > /dev/null 2>&1 || true
sleep 26
shot 20-before.png
adb shell input tap 144 311 > /dev/null 2>&1 || true
sleep 3
shot 21-settings.png
for i in 1 2 3 4; do adb shell input tap 537 599 > /dev/null 2>&1 || true; sleep 1; done
sleep 3
shot 22-zoomed-settings.png
adb shell input tap 100 267 > /dev/null 2>&1 || true   # «اقفل»
sleep 3
shot 23-zoomed-page.png
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
