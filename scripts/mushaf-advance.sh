#!/usr/bin/env bash
# عيّنة ٣٢ صفحة: عروض الحروف على مقاس مرجعي ١٥٫٢ (QCFFIXED).
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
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
PAGES="1 21 41 61 81 101 121 141 161 181 201 221 241 261 281 301 321 341 361 381 401 421 441 461 481 501 521 541 561 581 600 604"
for p in $PAGES; do
  open "tab=mushaf&page=$p"; sleep 22
  echo "done $p"
done
adb logcat -d -s Sabil > passes.txt 2>&1 || fail "logcat"
grep -c QCFFIXED passes.txt | sed 's/^/QCFFIXED lines: /'
grep -o '"page":[0-9]*' passes.txt | sort -u | wc -l | sed 's/^/distinct pages: /'
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
