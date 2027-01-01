#!/usr/bin/env bash
# وضع الصفحة الواحدة على نفس البناء: «صفحتين» عند (٦٩١،٦٧) هو زرار الوضع
# (التطبيق بيرجع وضع آخر جلسة). الضغط عليه بيحوّل لوضع الصفحة الواحدة.
# ملاحظة: «ورقى»/«أبيض» اللي جنبه زرار ورق/ثيم، مش الوضع (اتقفش ١ يناير).
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
adb wait-for-device
adb shell wm size 2340x1080 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 420 > /dev/null 2>&1 || fail "wm density"
adb shell settings put system accelerometer_rotation 0 > /dev/null 2>&1 || true
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
sleep 2
adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
sleep 0.5
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=446&full=1'" > /dev/null 2>&1 || true
sleep 10
shot "00-asis.png"
adb shell input tap 691 67 > /dev/null 2>&1 || true   # صفحتين/ورقى = زرار الوضع
sleep 8; shot "a-single.png"
adb shell input tap 691 67 > /dev/null 2>&1 || true
sleep 8; shot "b-spread.png"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
