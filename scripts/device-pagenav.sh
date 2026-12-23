#!/usr/bin/env bash
# Does the app honour the page parameter? The earlier script passed
# "tab=mushaf&page=294" as a bare argv to `adb shell`, where the device shell
# treats & as a command separator, so the page may never have arrived. This
# quotes the whole command for the device shell and also dumps the URL the app
# reports in Settings, which shows the query it actually loaded.
set -u
PKG=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
navq() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
  echo "opened $1"
}
dump_ui() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true; adb shell cat /sdcard/ui.xml > "ui-$1.xml" 2>/dev/null || true; }
adb wait-for-device
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 && echo installed
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

for p in 1 294 587; do
  navq "tab=mushaf&page=$p"
  sleep 22
  shot "page-$p.png"
done
# what query did the app load? the diagnostics block in Settings prints the URL
navq "tab=settings"
sleep 14
dump_ui settings
grep -o 'text="[^"]*index.html[^"]*"' ui-settings.xml | head -3 > 02-url.txt
cat 02-url.txt
md5sum page-*.png
