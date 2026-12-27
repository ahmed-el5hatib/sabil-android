#!/usr/bin/env bash
# صفحتين متقابلتين في الوضع الأفقي (في الرأسي التطبيق بيعرض صفحة واحدة).
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 0.5
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
}
adb wait-for-device
adb shell wm size 1080x2340 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 420 > /dev/null 2>&1 || fail "wm density"
adb shell settings put system accelerometer_rotation 0 > /dev/null 2>&1 || true
adb shell settings put system user_rotation 1 > /dev/null 2>&1 || true
sleep 2
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell dumpsys window displays | grep -E 'cur=' | head -1 | tee 03-window.txt
adb logcat -c > /dev/null 2>&1 || true
sleep 3
for p in 446 100; do
  open "tab=mushaf&page=$p"; sleep 9
  shot "land-$p.png"
  adb shell input tap 760 320 > /dev/null 2>&1 || true
  sleep 6
  shot "land-spread-$p.png"; echo "landscape $p"
done
adb shell settings put system user_rotation 0 > /dev/null 2>&1 || true
adb logcat -d -s Sabil > passes.txt 2>&1 || true
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
