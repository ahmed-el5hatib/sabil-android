#!/usr/bin/env bash
# Captures the surfaces the 0.41.0 shared core brought to the phone: the Hijri
# date on home, the prayer report, the muezzin row in settings, and the mushaf
# with its verse marks. Screenshots only; this script asserts nothing it cannot
# show in a picture.
set -u

PACKAGE=app.sabil.mobile

shot() {
  adb exec-out screencap -p > "$1" || true
  echo "shot $1"
}

open() {
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 1
  adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "$1" > /dev/null 2>&1 || true
  sleep 4
  echo "opened $1"
}

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

# 1. Home: prayer times and the Hijri date from the shared core.
open "tab=home"
sleep 2
shot 01-home.png

# 2. Prayer report: the screen the new core component draws.
open "tab=salati&sub=report"
sleep 3
shot 02-salati-report.png

# 3. Settings, then the same screen scrolled towards the recitation section,
#    where the muezzin voice is chosen.
open "tab=settings"
sleep 2
shot 03-settings.png
adb shell input swipe 540 1500 540 600 300
sleep 1
shot 04-settings-scroll1.png
adb shell input swipe 540 1500 540 600 300
sleep 1
shot 05-settings-scroll2.png

# 4. Mushaf, then a long press on a verse to open its actions.
open "tab=mushaf&page=2"
sleep 3
shot 06-mushaf.png
adb shell input swipe 540 900 540 900 900
sleep 2
shot 07-mushaf-ayah.png

echo "done"
