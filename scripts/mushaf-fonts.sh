#!/usr/bin/env bash
# تحقيق في «المصحف بايظ»: هل المشكلة في تحميل خطوط QCF4 وقت التشغيل؟
# الحالة أ: نت شغّال + أول فتح (الخط بيتحمّل) · الحالة ب: مفيش نت + كاش فاضي.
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

echo "== A. أول فتح بنت =="
adb logcat -c > /dev/null 2>&1 || true
open "tab=mushaf&page=1"; sleep 25
shot 10-online-page1.png
open "tab=mushaf&page=604"; sleep 20
shot 11-online-page604.png
adb logcat -d > logcat-online.txt 2>/dev/null || true
grep -iE "jsdelivr|githubusercontent|qcf|font|CORS|ERR_" logcat-online.txt | tail -40 > 12-online-log.txt || true

echo "== B. كاش فاضي + مفيش نت =="
adb shell pm clear "$PKG" > /dev/null 2>&1 || true
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell cmd connectivity airplane-mode enable > /dev/null 2>&1 || adb shell settings put global airplane_mode_on 1
adb shell svc wifi disable > /dev/null 2>&1 || true
adb shell svc data disable > /dev/null 2>&1 || true
sleep 3
adb shell ping -c 1 -W 2 8.8.8.8 > 13-offline-ping.txt 2>&1 || true
adb logcat -c > /dev/null 2>&1 || true
open "tab=mushaf&page=1"; sleep 20
shot 20-offline-page1.png
adb logcat -d > logcat-offline.txt 2>/dev/null || true
grep -iE "jsdelivr|githubusercontent|qcf|font|CORS|ERR_" logcat-offline.txt | tail -40 > 21-offline-log.txt || true
adb shell cmd connectivity airplane-mode disable > /dev/null 2>&1 || true
adb shell svc wifi enable > /dev/null 2>&1 || true

echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
