#!/usr/bin/env bash
# صفحة ٦٠٠: قياسات الكور مقابل الـview في أول ضبط وبعد إخفاء/إظهار الأدوات.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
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
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=600'" > /dev/null 2>&1 || true
sleep 24
adb logcat -d -s Sabil > log-first.txt 2>&1 || fail "logcat first"
grep -c QCFP600 log-first.txt | sed 's/^/QCFP600 first: /'
shot p600-first.png
adb shell "input tap 540 1200; input tap 540 1200"; sleep 7
adb logcat -d -s Sabil > log-after-hide.txt 2>&1 || fail "logcat hide"
shot p600-hidden.png
adb shell "input tap 540 1200; input tap 540 1200"; sleep 7
adb logcat -d -s Sabil > log-after-show.txt 2>&1 || fail "logcat show"
grep -c QCFP600 log-after-show.txt | sed 's/^/QCFP600 after show: /'
shot p600-shown.png
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
