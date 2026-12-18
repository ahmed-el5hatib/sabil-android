#!/usr/bin/env bash
# The player, all three paths, the same five conditions, one dump per step.
#
# Audio (a recitation), radio (a live stream) and a lesson (the WebView) behave
# differently on Android, so each is exercised separately: background, screen
# off, a notification, an app switch, and a network drop that comes back.
set -u
PACKAGE=app.sabil.mobile
SERIES=PLt5Z861eAyAIjP5wfoMZtet6PG6TtCMVc

shot() { adb exec-out screencap -p > "$1" || true; }
dump() { adb shell dumpsys media_session > "$1" || true; }
open() {
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 1
  adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "$1" > /dev/null 2>&1 || true
  sleep "${2:-18}"
}

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
# Without this the first launch sits behind the notification permission dialog
# and no path ever starts: that is what invalidated the radio and lesson rows.
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell pm grant "$PACKAGE" android.permission.ACCESS_FINE_LOCATION > /dev/null 2>&1 || true
adb shell cmd appops set "$PACKAGE" POST_NOTIFICATION allow > /dev/null 2>&1 || true
adb logcat -c || true

run_case_after_start() {
  local path="$1"
  shot "${path}-0-start.png"
  dump "${path}-1-start.txt"
  adb shell input keyevent KEYCODE_HOME || true
  sleep 60
  dump "${path}-2-bg-1min.txt"
  sleep 90
  dump "${path}-3-bg-3min.txt"
  adb shell cmd notification post -S bigtext -t "سبيل" mat "$path" > /dev/null 2>&1 || true
  sleep 8
  dump "${path}-4-after-notification.txt"
  adb shell input keyevent KEYCODE_POWER || true
  sleep 45
  dump "${path}-5-screen-off.txt"
  adb shell input keyevent KEYCODE_WAKEUP || true
  sleep 3
  adb shell input keyevent KEYCODE_APP_SWITCH || true
  sleep 6
  adb shell input keyevent KEYCODE_HOME || true
  sleep 20
  dump "${path}-6-after-appswitch.txt"
  adb shell am start -n "$PACKAGE/.MainActivity" > /dev/null 2>&1 || true
  sleep 8
  shot "${path}-7-back-in-app.png"
  adb shell svc wifi disable || true
  adb shell svc data disable || true
  sleep 25
  dump "${path}-8-network-down.txt"
  adb shell svc wifi enable || true
  adb shell svc data enable || true
  sleep 45
  dump "${path}-9-network-back.txt"
  shot "${path}-10-after-network.png"
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
}

run_case() {
  local path="$1" query="$2"
  open "$query" 22
  shot "${path}-0-start.png"
  dump "${path}-1-start.txt"

  # a: long background stretch
  adb shell input keyevent KEYCODE_HOME || true
  sleep 60
  dump "${path}-2-bg-1min.txt"
  sleep 90
  dump "${path}-3-bg-3min.txt"

  # b: notification while in the background
  adb shell cmd notification post -S bigtext -t "سبيل" mat "$path" > /dev/null 2>&1 || true
  sleep 8
  dump "${path}-4-after-notification.txt"

  # c: screen off, then on
  adb shell input keyevent KEYCODE_POWER || true
  sleep 45
  dump "${path}-5-screen-off.txt"
  adb shell input keyevent KEYCODE_WAKEUP || true
  sleep 3

  # d: app switch away and back
  adb shell input keyevent KEYCODE_APP_SWITCH || true
  sleep 6
  adb shell input keyevent KEYCODE_HOME || true
  sleep 20
  dump "${path}-6-after-appswitch.txt"
  adb shell am start -n "$PACKAGE/.MainActivity" > /dev/null 2>&1 || true
  sleep 8
  shot "${path}-7-back-in-app.png"

  # e: network down and back
  adb shell svc wifi disable || true
  adb shell svc data disable || true
  sleep 25
  dump "${path}-8-network-down.txt"
  adb shell svc wifi enable || true
  adb shell svc data enable || true
  sleep 45
  dump "${path}-9-network-back.txt"
  shot "${path}-10-after-network.png"
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
}

run_case "audio" "play=0"

# The radio tab opens on a station card; nothing plays until the button is
# pressed, so the matrix presses it before it starts measuring.
open "tab=radio" 16
adb shell input tap 556 1113 || true
sleep 12
run_case_after_start "radio"

run_case "lesson" "play=video:$SERIES"

adb logcat -d > logcat.txt || true
grep -iE "Sabil|chromium|MediaPlayer|AndroidRuntime|AudioFocus|ERR_" logcat.txt | tail -400 > app-log.txt || true
ls -l ./*.png ./*.txt || true
