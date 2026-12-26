#!/usr/bin/env bash
# صفحات آخر المصحف: صورة بعد الفتح، وصورة بعد ٣٠ ثانية (الخط بيتحمّل ويتكاش)،
# وصورة بعد إخفاء/إظهار الأدوات (بيعيد الضبط). لو التجاوز اختفى في التانية
# فالمشكلة خط لسه بيتحمّل مش هندسة.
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
sleep 3
for p in 600 595 305; do
  open "tab=mushaf&page=$p"; sleep 22
  shot "p$p-a-open.png"
  sleep 30
  shot "p$p-b-50s.png"
  adb shell "input tap 540 1200; input tap 540 1200"; sleep 6
  shot "p$p-c-after-hud.png"
  adb shell "input tap 540 1200; input tap 540 1200"; sleep 6
  shot "p$p-d-back.png"
done
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
