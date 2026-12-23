#!/usr/bin/env bash
# Is the missing text a property of the 0.22.14 build, or of upgrading over 0.22.13?
set -u
PKG=app.sabil.mobile
NEW_APK=/tmp/sabil.apk
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
open() { adb shell am force-stop "$PKG" >/dev/null 2>&1 || true; sleep 1; adb shell am start -W -n "$PKG/.MainActivity" -e sabilQuery "$1" >/dev/null 2>&1 || true; echo "opened $1"; }
grant() { adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true; }
adb wait-for-device

echo "== A. fresh install of 0.22.14 =="
adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$NEW_APK" > a-install.txt 2>&1 && echo "installed fresh"
grant
open "tab=home"; sleep 15; shot A1-home.png
open "tab=settings"; sleep 12; shot A2-settings.png
open "tab=mushaf&page=1"; sleep 25; shot A3-mushaf-p1.png
adb shell dumpsys package "$PKG" | grep -E 'versionName|firstInstallTime|lastUpdateTime' > a-ver.txt

echo "== B. upgrade over it, then clear app data =="
adb install -r "$NEW_APK" > b-install.txt 2>&1 && echo "reinstalled over itself"
grant
open "tab=home"; sleep 15; shot B1-home.png
adb shell pm clear "$PKG" >/dev/null 2>&1 && echo "data cleared"
grant
open "tab=home"; sleep 15; shot B2-home-after-clear.png
open "tab=mushaf&page=1"; sleep 25; shot B3-mushaf-after-clear.png

echo "== C. webview cache dirs =="
adb shell run-as "$PKG" ls -la app_webview 2>&1 | head -20 > c-webview.txt
adb shell run-as "$PKG" du -sk app_webview 2>&1 | head -5 >> c-webview.txt

adb logcat -d > logcat.txt || true
grep -iE 'CONSOLE|ERR_|font|chromium' logcat.txt | tail -40 > d-log.txt || true
echo done
