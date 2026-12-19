#!/usr/bin/env bash
# Audit pass N (0.21.3): the marks list inside full reading mode, with real content.
# Coordinates read off the 1080x2340 capture of this exact build:
#   HUD row 1: «✕ خروج» center (972,182)   HUD row 2: ورقي(1000) ☆(810) العلامات(645) تلاوة(450) ⋮(320), y=305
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
tx() { echo $((W * $1 / 1080)); }
ty() { echo $((H * $1 / 2340)); }

sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 9
shot 01-reader.png

# Bookmarks the current page from the HUD (☆ -> ★), so the marks list has an entry.
adb shell input tap $(tx 810) $(ty 305)
sleep 2
shot 02-starred.png

# Opens العلامات in the HUD.
adb shell input tap $(tx 645) $(ty 305)
sleep 2
shot 03-marks.png

# Toggles it shut again.
adb shell input tap $(tx 645) $(ty 305)
sleep 2
shot 04-marks-closed.png

# خروج.
adb shell input tap $(tx 972) $(ty 182)
sleep 3
shot 05-after-exit.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -10 || true

echo "done"
