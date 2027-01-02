#!/usr/bin/env bash
# استطلاع ٢: من قائمة الضغط المطوّل لشاشة الودجات ولحد ما نلاقي صبل.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
adb wait-for-device
adb shell wm size 1080x2340 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 440 > /dev/null 2>&1 || fail "wm density"
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell am start -W -n "$PKG/.MainActivity" > /dev/null 2>&1 || fail "start"
sleep 14
adb shell input keyevent KEYCODE_HOME > /dev/null 2>&1 || true
sleep 4
adb shell input swipe 540 1200 540 1200 1000 > /dev/null 2>&1 || true
sleep 4
adb shell input tap 652 890 > /dev/null 2>&1 || true      # Widgets
sleep 5; shot "10-picker.png"
adb shell input swipe 540 1700 540 900 400 > /dev/null 2>&1 || true
sleep 3; shot "11-picker-scroll1.png"
adb shell input swipe 540 1700 540 900 400 > /dev/null 2>&1 || true
sleep 3; shot "12-picker-scroll2.png"
adb shell input swipe 540 1700 540 900 400 > /dev/null 2>&1 || true
sleep 3; shot "13-picker-scroll3.png"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
