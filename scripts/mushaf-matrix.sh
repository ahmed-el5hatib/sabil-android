#!/usr/bin/env bash
# مصفوفة الحالات: الأدوات ظاهرة/مخفية ذهابًا وعودة مرتين، على ١٠٠٪ و١٤٠٪،
# ثم إعادة تشغيل والتكبير محفوظ، وصفحة ١ و٦٠٤.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
lg() { adb logcat -d -s Sabil > "${1%.png}-logcat.txt" 2>&1 || fail "logcat $1"; }
dbl() { adb shell "input tap 540 1200; input tap 540 1200"; sleep 5; }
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

open "tab=mushaf&page=100"; sleep 26
shot 01-p100-100-on.png
dbl; shot 02-p100-100-off.png; lg 02-p100-100-off.png
dbl; shot 03-p100-100-on2.png
dbl; shot 04-p100-100-off2.png
dbl; shot 05-p100-100-on3.png

# ١٤٠٪
adb shell input tap 144 311 > /dev/null 2>&1; sleep 3
for i in 1 2 3 4; do adb shell input tap 537 599 > /dev/null 2>&1; sleep 1; done
adb shell input tap 100 267 > /dev/null 2>&1; sleep 6
shot 06-p100-140-on.png; lg 06-p100-140-on.png
dbl; shot 07-p100-140-off.png; lg 07-p100-140-off.png
dbl; shot 08-p100-140-on2.png

# إعادة تشغيل والتكبير محفوظ
open "tab=mushaf&page=100"; sleep 26
shot 09-restart-100.png
dbl; shot 10-restart-100-off.png
dbl; shot 11-restart-100-on2.png

open "tab=mushaf&page=604"; sleep 24
shot 12-p604-restart.png
open "tab=mushaf&page=1"; sleep 24
shot 13-p1-restart.png

echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
