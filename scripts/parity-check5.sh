#!/usr/bin/env bash
# Fifth pass: a verse mark is only real if you can find it again, so this pass
# places one, reopens the mushaf from scratch, and tries the index buttons the
# ⋮ opens until one of them lists the mark.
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

mark_one_verse() {
  adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))
  sleep 1
  adb shell input tap $((W / 2)) $((H * 45 / 100))
  sleep 2
  adb shell input tap $((W * 555 / 1000)) $((H * 947 / 1000))
  sleep 2
  adb shell input tap $((W * 114 / 1000)) $((H * 947 / 1000))
  sleep 2
}

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}')
W=${SIZE%x*}
H=${SIZE#*x}
echo "screen ${W}x${H}"

# 1. Place the mark, then open the ⋮ panel and photograph it as it comes.
open "tab=mushaf"
sleep 2
mark_one_verse
adb shell input tap $((W * 512 / 1000)) $((H * 134 / 1000))
sleep 2
shot 01-menu-open.png

# 2. Try the index buttons across the row the panel opens.
for x in 580 450 720 300; do
  open "tab=mushaf"
  sleep 2
  adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))
  sleep 1
  adb shell input tap $((W * 512 / 1000)) $((H * 134 / 1000))
  sleep 2
  adb shell input tap $((W * x / 1000)) $((H * 175 / 1000))
  sleep 2
  shot "02-index-x${x}.png"
done

echo "done"
