#!/usr/bin/env bash
# خط الأساس: وضع الصفحتين على ٠٫٢٢٫٥٥ (من غير إصلاح الغلاف) في نفس الشباك العريض.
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
curl -sL -o /tmp/base.apk "https://github.com/ahmed-el5hatib/sabil-android/releases/download/v0.22.55/Sabil-0.22.55.apk" || fail "download"
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
# هل القاعدة وصلت الحزمة أصلًا؟
{ unzip -l /tmp/sabil.apk | grep -E 'assets/www' | head -5
  for f in $(unzip -l /tmp/sabil.apk | awk '/assets\/www\/assets\/.*\.(css|js)$/ {print $4}'); do
    echo "-- $f"; unzip -p /tmp/sabil.apk "$f" | grep -o "aspect-ratio: 1 / 2" | head -2
    unzip -p /tmp/sabil.apk "$f" | grep -o "mushaf-spread-page{[^}]*}" | head -2
  done; } > 10-css-probe.txt 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
sleep 2
adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
sleep 0.5
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=446&full=1'" > /dev/null 2>&1 || true
sleep 9; shot "a-single.png"
adb shell input tap 760 320 > /dev/null 2>&1 || true
sleep 7; shot "b-spread.png"
adb shell dumpsys window | grep -q "mCurrentFocus.*$PKG" || fail "app not in front"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
