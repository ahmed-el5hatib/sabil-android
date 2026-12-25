#!/usr/bin/env bash
# Evidence for 0.22.19: the version number as the app itself shows it.
# Workflow mobile-verify: ref=audit/multisura, apk_url=<v0.22.19 apk>,
# script_path=scripts/version-shot.sh (the apk is already at /tmp/sabil.apk).
set -u
PKG=app.sabil.mobile
NEW_VERSION="${NEW_VERSION:-0.22.19}"
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
  echo "opened $1"
}

adb wait-for-device
# the workflow only downloads the published apk when apk_url is set; install it here
if [ -f /tmp/sabil.apk ]; then
  adb install -r /tmp/sabil.apk > 08-install.txt 2>&1 && echo "install: Success" || { fail "install of /tmp/sabil.apk"; cat 08-install.txt; }
else
  fail "no /tmp/sabil.apk to install"
fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
{
  echo "device: $(adb shell getprop ro.product.model) / Android $(adb shell getprop ro.build.version.release)"
  adb shell dumpsys package "$PKG" | grep -E 'versionName|versionCode' | head -2
} | tee 09-new-version.txt
grep -q "versionName=$NEW_VERSION" 09-new-version.txt || fail "installed build is not $NEW_VERSION"

# ------------------------------------------------------- settings, scrolled down
open "tab=settings"; sleep 18
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
adb shell cat /sdcard/ui.xml > ui-settings-top.xml 2>/dev/null || true
for i in 1 2 3 4 5 6 7 8 9 10; do
  adb shell input swipe 540 1900 540 500 250 > /dev/null 2>&1 || true
  sleep 1
done
sleep 3
shot 80-settings-bottom.png
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
adb shell cat /sdcard/ui.xml > ui-settings-bottom.xml 2>/dev/null || true
grep -o 'text="[^"]*"' ui-settings-bottom.xml 2>/dev/null | sed 's/text="//;s/"$//' > 81-settings-bottom-text.txt || true

# ------------------------------------------------------------------ the drawer
open "tab=home"; sleep 14
adb shell input tap 960 200 > /dev/null 2>&1 || true
sleep 3
shot 82-drawer.png
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
adb shell cat /sdcard/ui.xml > ui-drawer.xml 2>/dev/null || true
grep -o 'text="[^"]*"' ui-drawer.xml 2>/dev/null | sed 's/text="//;s/"$//' > 83-drawer-text.txt || true

echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all audit steps passed"
exit 0
