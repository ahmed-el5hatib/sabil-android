#!/usr/bin/env bash
# هل صفحة ٦٠٠ بتترسم بنفس الشكل في كل فتحة باردة؟ ٣ فتحات + سجل + صور.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
sleep 3
for n in 1 2 3; do
  adb logcat -c > /dev/null 2>&1 || true
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 2
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=600'" > /dev/null 2>&1 || true
  sleep 24
  shot "run$n.png"
  adb logcat -d -s Sabil > "run$n-log.txt" 2>&1 || fail "logcat $n"
  echo "--- run$n last QCFP600:"; grep QCFP600 "run$n-log.txt" | tail -1 | cut -c1-400
  echo "--- run$n frame/stage:"; grep -E 'layout-enter|QCFDBG ro' "run$n-log.txt" | tail -2 | cut -c1-200
done
md5sum run1.png run2.png run3.png | tee 90-md5.txt
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
