#!/usr/bin/env bash
# Audit pass A:
#   1. Does a صلاتي deep link with a sub actually land on that sub?
#   2. Where do the mushaf tools live, so a verse mark can be found again?
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}')
W=${SIZE%x*}
H=${SIZE#*x}
echo "screen ${W}x${H}"

# 1. The deep links, one per sub-tab, each from a cold start.
for sub in history report adhan qibla; do
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 2
  adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=salati&sub=$sub'" > /dev/null 2>&1 || true
  sleep 7
  shot "01-salati-$sub.png"
done

# 2. The mushaf: mark a verse, then look for the tools that list marks.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 2
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf'" > /dev/null 2>&1 || true
sleep 6
adb shell input tap $((W * 77 / 100)) $((H * 29 / 100))
sleep 1
adb shell input tap $((W / 2)) $((H * 45 / 100))
sleep 2
adb shell input tap $((W * 555 / 1000)) $((H * 947 / 1000))
sleep 2
adb shell input tap $((W * 114 / 1000)) $((H * 947 / 1000))
sleep 2
# tap the middle of the page for the tools
adb shell input tap $((W / 2)) $((H * 55 / 100))
sleep 2
shot 02-mushaf-tools.png
adb shell input tap $((W / 2)) $((H * 55 / 100))
sleep 1
shot 03-mushaf-tools-again.png

adb logcat -d -v time > logcat.txt 2>&1
grep -a "loading http" logcat.txt | tail -8 > loading.txt
echo "=== loading lines ==="
cat loading.txt
echo "done"
