#!/usr/bin/env bash
# Third pass: the verse mark itself, and the three صلاتي sub-tabs the phone's
# deep links could not reach before 0.17.1 (السجل، التقرير، الأذان والمواقيت).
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

# 1. Verse mark: open the mushaf, pick a verse, mark it, close the sheet.
open "tab=mushaf"
sleep 2
adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))   # dismiss the fullscreen hint
sleep 1
adb shell input tap $((W / 2)) $((H * 45 / 100))          # select a verse
sleep 2
shot 01-ayah-bar.png
adb shell input tap $((W * 66 / 100)) $((H * 95 / 100))   # علامة
sleep 2
shot 02-marked-sheet.png
adb shell input tap $((W * 11 / 100)) $((H * 95 / 100))   # close the sheet
sleep 2
shot 03-page-after-mark.png

# 2. The mark has to survive a restart to be a mark and not a highlight.
open "tab=mushaf"
sleep 2
adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))
sleep 1
shot 04-page-after-restart.png

# 3. The three صلاتي sub-tabs.
open "tab=salati&sub=history"
sleep 2
shot 05-salati-history.png
open "tab=salati&sub=report"
sleep 2
shot 06-salati-report.png
open "tab=salati&sub=adhan"
sleep 2
shot 07-salati-adhan.png
adb shell input swipe $((W / 2)) $((H * 78 / 100)) $((W / 2)) $((H * 30 / 100)) 250
sleep 1
shot 08-salati-adhan-scrolled.png

echo "done"
