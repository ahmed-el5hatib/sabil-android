#!/usr/bin/env bash
# مقارنة نفس الصفحة في إصدارين تحت نفس الظروف:
#   A: نت شغّال (الخط بيتحمّل ويتكاش)  B: أوفلاين والخط متكاش  C: أوفلاين وكاش فاضي.
# لقطات B هي المقارنة الحقيقية: مفيش دايلوج تحديث ومفيش شبكة، فالفرق لو موجود يبقى فرق تخطيط.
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
net_off() {
  adb shell cmd connectivity airplane-mode enable > /dev/null 2>&1 || adb shell settings put global airplane_mode_on 1
  adb shell svc wifi disable > /dev/null 2>&1 || true
  adb shell svc data disable > /dev/null 2>&1 || true
  sleep 3
}
net_on() {
  adb shell cmd connectivity airplane-mode disable > /dev/null 2>&1 || true
  adb shell svc wifi enable > /dev/null 2>&1 || true
  sleep 3
}

adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName|versionCode' | head -2 | tee 02-version.txt
net_on
adb shell wm size | tee 03-size.txt

echo "== A. نت شغّال: الخط بيتحمّل ويتكاش =="
adb logcat -c > /dev/null 2>&1 || true
open "tab=mushaf&page=1"; sleep 28
open "tab=mushaf&page=604"; sleep 22
adb logcat -d > logcat-online.txt 2>/dev/null || true
grep -iE "jsdelivr|githubusercontent|qcf|font|CORS|ERR_" logcat-online.txt | tail -40 > 12-online-log.txt || true

echo "== B. أوفلاين والخط متكاش =="
net_off
adb shell ping -c 1 -W 2 8.8.8.8 > 13-offline-ping.txt 2>&1 || true
grep -q "1 received\|1 packets received" 13-offline-ping.txt && fail "still online in phase B"
open "tab=mushaf&page=1"; sleep 22
shot 30-cached-page1.png
open "tab=mushaf&page=604"; sleep 20
shot 31-cached-page604.png
adb logcat -d > logcat-cached.txt 2>/dev/null || true
grep -iE "qcf|font|ERR_" logcat-cached.txt | tail -40 > 32-cached-log.txt || true

echo "== C. أوفلاين وكاش فاضي =="
adb shell pm clear "$PKG" > /dev/null 2>&1 || true
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
open "tab=mushaf&page=1"; sleep 20
shot 40-nocache-page1.png
net_on

echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
