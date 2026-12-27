#!/usr/bin/env bash
# الصفحات اللي فيها حبر بره الإطار أفقيًا: صور كاملة للمقارنة بالبكسل.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 0.5
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=$1'" > /dev/null 2>&1 || true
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
for p in 446 371 507 274 576; do
  open "$p"; sleep 6
  shot "p$p.png"; echo "shot $p"
done
adb logcat -d -s Sabil > passes.txt 2>&1 || true
grep -o "QCFFIT .*" passes.txt | tail -20 > qcffit.txt 2>/dev/null || true
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
