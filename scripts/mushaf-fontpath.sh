#!/usr/bin/env bash
# مسار الخطوط على 0.22.27: (أ) عادي، (ب) jsDelivr مسدود والميرور شغال،
# (ج) المصدرين مسدودين، (د) أوفلاين والخط متكاش.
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
hosts_block() {
  for h in "$@"; do
    adb shell "grep -q ' $h' /etc/hosts || echo '127.0.0.1 $h' >> /etc/hosts" > /dev/null 2>&1 || fail "hosts $h"
  done
  adb shell cat /etc/hosts > 05-hosts.txt 2>/dev/null || true
}
hosts_reset() {
  adb shell "sed -i '/cdn.jsdelivr.net/d; /raw.githubusercontent.com/d' /etc/hosts" > /dev/null 2>&1 || true
}

adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
adb root > /dev/null 2>&1 || true
adb remount > /dev/null 2>&1 || true
sleep 3

echo "== أ. عادي: الخط بيتحمّل ويتكاش =="
open "tab=mushaf&page=1"; sleep 26
shot 10-normal-page1.png

echo "== ب. jsDelivr مسدود، الميرور شغال =="
hosts_block cdn.jsdelivr.net
adb shell ping -c 1 -W 2 cdn.jsdelivr.net > 11-ping-jsdelivr.txt 2>&1 || true
open "tab=mushaf&page=2"; sleep 30
shot 20-jsdelivr-blocked-page2.png

echo "== ج. المصدرين مسدودين =="
hosts_block raw.githubusercontent.com
adb shell ping -c 1 -W 2 raw.githubusercontent.com > 21-ping-raw.txt 2>&1 || true
open "tab=mushaf&page=3"; sleep 32
shot 30-both-blocked-page3.png
adb logcat -d > logcat-blocked.txt 2>/dev/null || true
grep -iE "jsdelivr|githubusercontent|font|ERR_" logcat-blocked.txt | tail -30 > 31-blocked-log.txt || true

hosts_reset

echo "== د. أوفلاين والخط متكاش (صفحة ١) =="
adb shell cmd connectivity airplane-mode enable > /dev/null 2>&1 || true
adb shell svc wifi disable > /dev/null 2>&1 || true
sleep 3
adb shell ping -c 1 -W 2 8.8.8.8 > 40-ping.txt 2>&1 || true
open "tab=mushaf&page=1"; sleep 22
shot 41-offline-cached-page1.png
adb shell cmd connectivity airplane-mode disable > /dev/null 2>&1 || true
adb shell svc wifi enable > /dev/null 2>&1 || true
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
