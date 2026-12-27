#!/usr/bin/env bash
# صفحتين متقابلتين من زر الشريط (٥٣٠٬٢١٠ في إحداثيات ٧٢٨ → ٧٨٦٬٣١١ على الجهاز).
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
sleep 2
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb logcat -c > /dev/null 2>&1 || true
sleep 3
for p in 446 100; do
  open "tab=mushaf&page=$p"; sleep 8
  shot "single-$p.png"
  adb shell input tap 786 311 > /dev/null 2>&1 || fail "tap spread"
  sleep 6
  shot "spread-$p.png"; echo "spread $p"
done
adb logcat -d -s Sabil > passes.txt 2>&1 || true
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
