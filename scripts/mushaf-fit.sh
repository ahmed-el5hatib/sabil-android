#!/usr/bin/env bash
# تحقق من إصلاح مقاس الصفحة (0.22.25): صفحة ١، صفحة كثيفة ١٠٠، صفحة ٦٠٤،
# وشريط الأدوات مفتوح عشان التكبير، مع تفريغ uiautomator لمعرفة هل الأزرار مكشوفة.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
  echo "opened $1"
}
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName|versionCode' | head -2 | tee 02-version.txt
adb shell cmd connectivity airplane-mode disable > /dev/null 2>&1 || true
adb shell svc wifi enable > /dev/null 2>&1 || true
sleep 3

for p in 1 100 604; do
  open "tab=mushaf&page=$p"; sleep 26
  shot "10-page$p.png"
done

# شريط الأدوات/القائمة: تفريغ الشجرة عشان نعرف إحداثيات أزرار التكبير
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
adb shell cat /sdcard/ui.xml > 30-ui.xml 2>/dev/null || true
grep -o 'text="[^"]*"' 30-ui.xml | sort -u | head -40 | tee 31-ui-texts.txt

echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
