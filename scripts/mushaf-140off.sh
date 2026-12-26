#!/usr/bin/env bash
# خلية ١٤٠٪ والأدوات مخفية: نلتقط الحالة + سجل QCFDBG fit-exit قبل/بعد الإخفاء.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
dump() { adb logcat -d -s Sabil > "$1" 2>&1 || fail "logcat $1"; grep -c 'QCFDBG' "$1" | sed "s/^/  QCFDBG lines in $1: /"; }
dbl() { adb shell "input tap 540 1200; input tap 540 1200"; sleep 5; }
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
adb logcat -c > /dev/null 2>&1 || true
sleep 3
adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
sleep 1
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=100'" > /dev/null 2>&1 || true
sleep 26
shot 01-p100-100-on.png
dump 01-logcat-100-on.txt
# ١٤٠٪ (نفس تسلسل المصفوفة)
adb shell input tap 144 311 > /dev/null 2>&1; sleep 3
for i in 1 2 3 4; do adb shell input tap 537 599 > /dev/null 2>&1; sleep 1; done
adb shell input tap 100 267 > /dev/null 2>&1; sleep 6
shot 02-p100-140-on.png
dump 02-logcat-140-on.txt
dbl
shot 03-p100-140-off.png
dump 03-logcat-140-off.txt
sleep 5
shot 04-p100-140-off-10s.png
dump 04-logcat-140-off-10s.txt
dbl
shot 05-p100-140-on2.png
dump 05-logcat-140-on2.txt
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
