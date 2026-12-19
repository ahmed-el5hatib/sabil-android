#!/usr/bin/env bash
# Audit pass P (0.21.4): the whole reading HUD on the shipped build.
# Coordinates measured from the 1080x2340 capture of this build (column clusters):
#   row 2 y=310: ⋮ 347 · تلاوة 490 · العلامات 691 · ☆ 851 · ورقي 984
#   row 1 y=182: ✕ خروج 972
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

sleep 5
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=2&full=1'" > /dev/null 2>&1 || true
sleep 9
shot 01-reader.png

# ١) تعليم الصفحة من ☆ — بعدها لازم يظهر عدّاد على زر «العلامات».
adb shell input tap 851 310
sleep 2
shot 02-starred.png

# ٢) قائمة العلامات.
adb shell input tap 691 310
sleep 2
shot 03-marks.png

# ٣) قفلها بنفس الزر.
adb shell input tap 691 310
sleep 2
shot 04-marks-closed.png

# ٤) لوحة ⋮.
adb shell input tap 347 310
sleep 2
shot 05-settings.png
adb shell input tap 347 310
sleep 2
shot 06-settings-closed.png

# ٥) الرجوع بيخرج من وضع القراءة.
adb shell input keyevent 4
sleep 3
shot 07-back.png

echo "--- console ---"
adb logcat -d 2>/dev/null | grep -iE "chromium: \[|AndroidRuntime|FATAL" | tail -10 || true

echo "done"
