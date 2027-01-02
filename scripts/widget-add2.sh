#!/usr/bin/env bash
# إضافة ويدجت صبل بسحب حقيقي (DOWN + MOVE + UP) من المعاينة لحد الشاشة.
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
sleep 16
adb shell input keyevent KEYCODE_HOME > /dev/null 2>&1 || true
sleep 4
adb shell input swipe 540 1200 540 1200 1000 > /dev/null 2>&1 || true
sleep 4
adb shell input tap 652 890 > /dev/null 2>&1 || true          # Widgets
sleep 5
for i in 1 2 3; do adb shell input swipe 540 1700 540 900 400 > /dev/null 2>&1; sleep 2; done
adb shell input tap 652 2076 > /dev/null 2>&1 || true         # سبيل
sleep 5; shot "30-expanded.png"
# سحب حقيقي: ضغط مطوّل بعدين تحريك بعدين سيب
adb shell input motionevent DOWN 540 1600 > /dev/null 2>&1 || fail "down"
sleep 1.2
adb shell input motionevent MOVE 540 1450 > /dev/null 2>&1 || true
sleep 0.4
adb shell input motionevent MOVE 540 1150 > /dev/null 2>&1 || true
sleep 0.4
adb shell input motionevent MOVE 540 800 > /dev/null 2>&1 || true
sleep 0.6
adb shell input motionevent MOVE 540 500 > /dev/null 2>&1 || true
sleep 0.8
adb shell input motionevent UP 540 500 > /dev/null 2>&1 || fail "up"
sleep 6; shot "31-after-drag.png"
adb shell dumpsys appwidget > 32-appwidget.txt 2>&1 || true
grep -c "app.sabil.mobile" 32-appwidget.txt || true
grep -A6 "Widgets:" 32-appwidget.txt | head -30
sleep 4; shot "33-home.png"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
