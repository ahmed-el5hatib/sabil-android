#!/usr/bin/env bash
# 0.22.27: ١٤٠٪ بالأدوات ظاهرة وبالأدوات مخفية — قياس الحبر مقابل الإطار.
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
shot 10-100pct-hud.png
# ١٤٠٪
adb shell input tap 144 311 > /dev/null 2>&1
sleep 3
for i in 1 2 3 4; do adb shell input tap 537 599 > /dev/null 2>&1; sleep 1; done
shot 20-settings.png
adb shell input tap 100 267 > /dev/null 2>&1
sleep 5
shot 21-140pct-hud.png
# اخفاء الأدوات بدبل تاب
adb shell input tap 540 1200 > /dev/null 2>&1; sleep 1; adb shell input tap 540 1200 > /dev/null 2>&1
sleep 5
shot 22-140pct-hudhidden.png
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
