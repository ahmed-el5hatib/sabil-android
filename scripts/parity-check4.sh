#!/usr/bin/env bash
# Fourth pass: the deep link into صلاتي lands on the tracker whatever sub it is
# given, so this pass taps the chips the way a person would, and places the
# verse mark at the coordinates the previous pass measured (علامة is the third
# button from the right once the تفسير pane is open).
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

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}')
W=${SIZE%x*}
H=${SIZE#*x}
echo "screen ${W}x${H}"

# 1. Verse mark, by tapping the button a person taps.
open "tab=mushaf"
sleep 2
adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))    # dismiss the fullscreen hint
sleep 1
adb shell input tap $((W / 2)) $((H * 45 / 100))           # select a verse
sleep 2
adb shell input tap $((W * 555 / 1000)) $((H * 947 / 1000)) # علامة
sleep 2
shot 01-after-mark-tap.png
adb shell input tap $((W * 114 / 1000)) $((H * 947 / 1000)) # close the sheet
sleep 2
shot 02-page-after-mark.png

# 2. Does the mark survive a restart?
open "tab=mushaf"
sleep 2
adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))
sleep 1
shot 03-page-after-restart.png

# 3. صلاتي sub-tabs, tapped on the chips.
open "tab=salati"
sleep 2
adb shell input tap $((W * 275 / 1000)) $((H * 295 / 1000))  # السجل
sleep 2
shot 04-salati-history.png
adb shell input tap $((W * 453 / 1000)) $((H * 295 / 1000))  # التقرير
sleep 2
shot 05-salati-report.png
adb shell input tap $((W * 813 / 1000)) $((H * 344 / 1000))  # الأذان والمواقيت
sleep 2
shot 06-salati-adhan.png
adb shell input swipe $((W / 2)) $((H * 78 / 100)) $((W / 2)) $((H * 30 / 100)) 250
sleep 1
shot 07-salati-adhan-scrolled.png

echo "done"
