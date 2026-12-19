#!/usr/bin/env bash
# يتحقق إن الواجهة بتكبر مع مقاس خط النظام، وإن صفحة المصحف لسه بتدخل الشاشة.
# بيصوّر: الإعدادات على المقاس الافتراضي، ونفسها على ١٫٣، وصفحة المصحف على ١٫٣.
set -u

PACKAGE=app.sabil.mobile

shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
open() {
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 1
  adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "$1" > /dev/null 2>&1 || true
  sleep 6
  # لو ظهر أي حوار نظام، اقفله
  adb shell input keyevent KEYCODE_BACK > /dev/null 2>&1 || true
  sleep 1
}

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
# إذن الإشعارات بيتغطى قبل الفتح، وإلا حوار النظام بيغطي الشاشة
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

# ١) المقاس الافتراضي
adb shell settings put system font_scale 1.0
open "tab=settings"
shot fs-default.png

# ٢) مقاس النظام مكبّر ١٫٣
adb shell settings put system font_scale 1.3
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
open "tab=settings"
shot fs-large.png

# ٣) صفحة المصحف على المقاس المكبّر — لازم تدخل الشاشة زي ما هي
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
open "tab=mushaf&page=3"
shot fs-mushaf-large.png

# ٤) رجّع المقاس زي ما كان
adb shell settings put system font_scale 1.0

echo "done"
