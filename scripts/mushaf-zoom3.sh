#!/usr/bin/env bash
# 0.22.26: تكبير الورقة (مش الحروف جوه إطار ثابت) + إخفاء الأدوات.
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
shot 10-page100-100pct.png
# إخفاء الأدوات بدبل تاب على الوسط
adb shell input tap 540 1200 > /dev/null 2>&1; adb shell input tap 540 1200 > /dev/null 2>&1
sleep 4
shot 11-page100-hud-hidden.png
adb shell input tap 540 1200 > /dev/null 2>&1; adb shell input tap 540 1200 > /dev/null 2>&1
sleep 3
# تكبير ٤ خطوات
adb shell input tap 144 311 > /dev/null 2>&1
sleep 3
for i in 1 2 3 4; do adb shell input tap 537 599 > /dev/null 2>&1; sleep 1; done
shot 20-settings-140.png
adb shell input tap 100 267 > /dev/null 2>&1
sleep 4
shot 21-page100-140pct.png
# سكرول لتحت عشان نشوف باقي الصفحة
adb shell input swipe 540 1500 540 700 300 > /dev/null 2>&1
sleep 3
shot 22-page100-140pct-scrolled.png
adb shell "am force-stop $PKG" > /dev/null 2>&1; sleep 1
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=604'" > /dev/null 2>&1 || true
sleep 24
shot 30-page604.png
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
