#!/usr/bin/env bash
# A/B on the mushaf page: 0.22.13 vs 0.22.14, with long waits.
#
# The 0.22.14 audit screenshots showed the page frame and the surah band but no
# text lines, on a cold emulator. The QCF fonts are downloaded on demand from a
# CDN and cached in IndexedDB, so this checks whether the text is simply late,
# and whether the previous build behaves the same.
set -u

PKG=app.sabil.mobile
OLD_URL="https://github.com/ahmed-el5hatib/sabil-android/releases/download/v0.22.13/Sabil-0.22.13.apk"
NEW_APK=/tmp/sabil.apk

shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell am start -W -n "$PKG/.MainActivity" -e sabilQuery "$1" > /dev/null 2>&1 || true
  echo "opened $1"
}
grant() { adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true; }
idb() { adb shell run-as "$PKG" du -sk app_webview/Default/IndexedDB 2>/dev/null || echo "no idb"; }

adb wait-for-device
curl -sSL -o /tmp/old.apk "$OLD_URL" || true

# ---- 0.22.13
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install /tmp/old.apk > 01-old-install.txt 2>&1 && echo "0.22.13 installed"
grant
open "tab=mushaf&page=1"
sleep 10; shot 10-old-p1-10s.png; idb | tee -a 90-idb.txt
sleep 20; shot 11-old-p1-30s.png; idb | tee -a 90-idb.txt
sleep 30; shot 12-old-p1-60s.png; idb | tee -a 90-idb.txt
sleep 60; shot 13-old-p1-120s.png; idb | tee -a 90-idb.txt
open "tab=mushaf&page=294"
sleep 30; shot 14-old-p294-30s.png
sleep 60; shot 15-old-p294-90s.png; idb | tee -a 90-idb.txt

# ---- 0.22.14 over it
adb install -r "$NEW_APK" > 02-new-install.txt 2>&1 && echo "0.22.14 installed over it"
grant
open "tab=mushaf&page=1"
sleep 10; shot 20-new-p1-10s.png; idb | tee -a 90-idb.txt
sleep 20; shot 21-new-p1-30s.png; idb | tee -a 90-idb.txt
sleep 30; shot 22-new-p1-60s.png; idb | tee -a 90-idb.txt
sleep 60; shot 23-new-p1-120s.png; idb | tee -a 90-idb.txt
open "tab=mushaf&page=294"
sleep 30; shot 24-new-p294-30s.png
sleep 60; shot 25-new-p294-90s.png; idb | tee -a 90-idb.txt

adb logcat -d > logcat.txt || true
grep -iE 'jsdelivr|githubusercontent|ERR_|CONSOLE|font' logcat.txt | tail -60 > 80-font-log.txt || true
echo "done"
