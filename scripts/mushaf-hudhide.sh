#!/usr/bin/env bash
# هل تجاوز النص للإطار عند إخفاء الأدوات دائم ولا لحظي؟ لقطتين بعد الإخفاء.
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
shot 10-hud-on.png
adb shell input tap 540 1200 > /dev/null 2>&1; sleep 1; adb shell input tap 540 1200 > /dev/null 2>&1
sleep 4
shot 20-hud-off-4s.png
sleep 10
shot 21-hud-off-14s.png
adb shell input tap 540 1200 > /dev/null 2>&1; sleep 1; adb shell input tap 540 1200 > /dev/null 2>&1
sleep 6
shot 30-hud-back.png
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
