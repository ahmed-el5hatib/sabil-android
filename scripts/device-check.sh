#!/usr/bin/env bash
# Runs the phone app on a booted Android device/emulator, screenshots all 10
# screens, verifies in-app lesson playback, and verifies background recitation
# playback (screen off + home + media_session metadata + kill & position resume).
set -u

PACKAGE=app.sabil.mobile
SHAARAWY_SERIES=PLt5Z861eAyAIjP5wfoMZtet6PG6TtCMVc

shot() {
  adb exec-out screencap -p > "$1" || true
  echo "shot $1"
}

open() {
  adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
  sleep 1
  adb shell am start -W -n "$PACKAGE/.MainActivity" -e sabilQuery "$1" > /dev/null 2>&1 || true
  echo "opened $1"
}

adb wait-for-device
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

# 1. All 10 screens in Cream mode
for entry in \
  "01-home.png:tab=home" \
  "02-mushaf.png:tab=mushaf" \
  "03-lessons.png:tab=lessons" \
  "04-recitations.png:tab=recitations" \
  "05-wird.png:tab=wird" \
  "06-playlists.png:tab=playlists" \
  "07-khatma.png:tab=khatma" \
  "08-duas.png:tab=duas" \
  "09-downloads.png:tab=downloads" \
  "10-settings.png:tab=settings"
do
  file="${entry%%:*}"
  query="${entry#*:}"
  open "$query"
  sleep 12
  shot "$file"
done

# 2. Dark mode check
open "tab=mushaf&theme=dark"
sleep 10
shot "11-mushaf-dark.png"

# 3. In-app lesson playback (Arabic Shaarawy playlist)
open "play=video:$SHAARAWY_SERIES"
sleep 20
shot "12-video-player.png"

# 4. Background audio playback: screen off, home, notification & lock-screen metadata, kill-resume
open "play=0"
sleep 18
shot "13-audio-player.png"

# Background the app (HOME) and turn screen off (POWER), confirm playback continues
adb shell input keyevent KEYCODE_HOME || true
sleep 3
adb shell input keyevent KEYCODE_POWER || true
sleep 5
adb shell dumpsys media_session > media_session_screenoff.txt || true
adb shell dumpsys notification --noredact | grep -A 25 "$PACKAGE" > notification_audio.txt || true
adb shell dumpsys audio > audio.txt || true

# A notification must not end the session: post one while it plays and look again.
adb shell dumpsys media_session > media_session_before_notification.txt || true
adb shell cmd notification post -S bigtext -t "سبيل" sabilcheck "إشعار أثناء التشغيل" > /dev/null 2>&1 || true
sleep 10
adb shell dumpsys media_session > media_session_after_notification.txt || true
shot "13b-after-notification.png"

# Wake screen back up, force-stop app, then inspect saved playback state & relaunch
adb shell input keyevent KEYCODE_WAKEUP || true
sleep 2
adb shell am force-stop "$PACKAGE" || true
sleep 2
adb shell run-as "$PACKAGE" cat shared_prefs/sabil.xml > prefs_after_kill.xml 2>&1 || true
open "tab=home"
sleep 12
shot "14-after-kill-relaunch.png"

# Back from a screen he navigated to must return to the screen before it
open "tab=home&then=duas"
sleep 14
shot "15a-before-back.png"
adb shell input keyevent 4 || true
sleep 4
shot "15b-after-back.png"
adb shell dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" > resumed_after_back.txt || true

# The cases his phone shows and the emulator has never tried: a long single
# track in the background, an app switch, and a stretch with the screen on.
open "play=0"
sleep 25
shot "16-longplay-start.png"
adb shell dumpsys media_session > ms_long_00.txt || true
adb shell input keyevent KEYCODE_HOME || true
sleep 60
adb shell dumpsys media_session > ms_long_01min.txt || true
sleep 120
adb shell dumpsys media_session > ms_long_03min.txt || true
adb shell dumpsys activity services "$PACKAGE" > services_after_3min.txt || true
adb shell input keyevent KEYCODE_APP_SWITCH || true
sleep 8
adb shell input keyevent KEYCODE_BACK || true
sleep 20
adb shell dumpsys media_session > ms_long_after_appswitch.txt || true
adb shell am start -n "$PACKAGE/.MainActivity" > /dev/null 2>&1 || true
sleep 6
shot "17-longplay-after-4min.png"

adb logcat -d > logcat.txt || true
grep -iE "Sabil|chromium|MediaPlayer|AndroidRuntime|ERR_|WebView" logcat.txt | tail -200 > app-log.txt || true
ls -l ./*.png ./*.txt ./*.xml || true
