#!/usr/bin/env bash
# Runs the phone app on a booted emulator and photographs what each screen shows.
#
# Called by .github/workflows/mobile-verify.yml as one command, because the
# emulator action mangles a multi-line script block. Every screen is opened by a
# launch query the shell understands, so nothing here has to guess where to tap.
set -u

PACKAGE=app.sabil.mobile
SERIES=PL92HwYx3aJlsSsJ9JhwF1BTeAYCPBNSRl

shot() {
  adb exec-out screencap -p > "$1" || true
  echo "shot $1"
}

open() {
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 2
  adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "$1" > /dev/null 2>&1 || true
  echo "opened $1"
}

adb wait-for-device
# A clean install, always: a leftover build from an earlier run is not evidence.
adb uninstall app.sabil.mobile > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb logcat -c || true

open "tab=home"
sleep 22
shot 01-home.png

open "play=video:$SERIES"
sleep 28
shot 02-video-player.png
adb shell dumpsys media_session > media_session_video.txt || true

open "tab=playlists"
sleep 18
shot 03-playlists.png

open "tab=downloads"
sleep 18
shot 04-downloads.png

open "play=0"
sleep 22
shot 05-audio-player.png
adb shell dumpsys media_session > media_session_audio.txt || true
adb shell dumpsys audio > audio.txt || true

adb logcat -d > logcat.txt || true
grep -iE "Sabil|chromium|MediaPlayer|AndroidRuntime|ERR_|WebView" logcat.txt | tail -150 > app-log.txt || true
ls -l ./*.png || true
