#!/usr/bin/env bash
# تشخيص: أرقام الضبط من التطبيق نفسه عبر logcat، في حالات إظهار/إخفاء الأدوات.
set -u
PKG=app.sabil.mobile
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
sleep 3
adb logcat -c > /dev/null 2>&1 || true
adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
sleep 1
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=100'" > /dev/null 2>&1 || true
sleep 26
adb logcat -d -s Sabil > 10-on.txt 2>/dev/null || true
adb shell "input tap 540 1200; input tap 540 1200"; sleep 6
adb logcat -d -s Sabil > 20-off.txt 2>/dev/null || true
adb shell "input tap 540 1200; input tap 540 1200"; sleep 6
adb logcat -d -s Sabil > 30-on2.txt 2>/dev/null || true
grep -c QCFDBG 10-on.txt 20-off.txt 30-on2.txt
exit 0
