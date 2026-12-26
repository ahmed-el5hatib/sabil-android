#!/usr/bin/env bash
# قياس مقاس الحرف من البكسلات: صفحات ١٠٠ و٦٠٠ و٦٠٣ وخمس صفحات سورة، صورتين لكل
# صفحة (md5) بنفس البناء ونفس المساحة.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
}
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
adb logcat -c > /dev/null 2>&1 || true
sleep 3
for p in 100 600 603 305 551 585 77 208; do
  open "tab=mushaf&page=$p"; sleep 24
  shot "p$p-1.png"
  sleep 8
  shot "p$p-2.png"
done
md5sum p*.png | tee 90-md5.txt
adb logcat -d -s Sabil > passes.txt 2>&1 || fail "logcat"
grep -c QCFPASS passes.txt | sed 's/^/QCFPASS lines: /'
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
