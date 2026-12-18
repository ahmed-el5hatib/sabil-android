#!/usr/bin/env bash
# Second pass: the surfaces the first pass missed because a system overlay sat
# on top of them. Dismisses the fullscreen hint, then photographs the mushaf,
# an ayah's action bar, the worship log, the report and the muezzin section.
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

# The system "Viewing full screen" hint covers the top of the mushaf on a fresh
# install; its button sits at about 77% across and 29% down.
dismiss_hint() {
  adb shell input tap $((W * 77 / 100)) $((H * 29 / 100)) || true
  sleep 1
}

# 1. Mushaf, with the hint dismissed.
open "tab=mushaf"
sleep 2
dismiss_hint
sleep 1
shot 01-mushaf-clean.png

# 2. Tap a verse to open its action bar.
adb shell input tap $((W / 2)) $((H * 45 / 100))
sleep 2
shot 02-ayah-bar.png

# 3. Worship log and weekly report.
open "tab=salati&sub=history"
sleep 2
shot 03-salati-history.png
open "tab=salati&sub=report"
sleep 2
shot 04-salati-report.png

# 4. Settings, walked down to the recitation and adhan sections.
open "tab=settings"
sleep 2
for step in 1 2 3 4 5 6; do
  adb shell input swipe $((W / 2)) $((H * 78 / 100)) $((W / 2)) $((H * 28 / 100)) 250
  sleep 1
  shot "05-settings-$step.png"
done

echo "done"
