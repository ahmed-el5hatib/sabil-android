#!/usr/bin/env bash
# Reciter playback check on a booted device: أحمد كاسب and محمد أحمد حسن.
#
# The launch hook ?play=<index> plays that reciter's queue from the same code
# path the recitations tab uses (RECITERS[i] -> suraQueue -> play), so playback
# is deterministic. The recitations tab is opened first and dumped so the
# screenshots show the list the user actually sees.
set -u
PKG=app.sabil.mobile
KASEB=303      # RECITERS index of ahmed-kaseb
HASSAN=302     # RECITERS index of muhammad-ahmed-hassan

shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
  echo "opened $1"
}
dump_ui() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true; adb shell cat /sdcard/ui.xml > "ui-$1.xml" 2>/dev/null || true; }
ms() { adb shell dumpsys media_session > "$1" 2>&1 || true; }
state() { grep -m3 -E 'state=PlaybackState|metadata: size|description=' "$1" | head -6; }

adb wait-for-device
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 && echo "installed 0.22.15"
adb shell dumpsys package "$PKG" | grep -E 'versionName' > 02-version.txt
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb logcat -c || true

# 1. the recitations tab as the user sees it
open "tab=recitations"; sleep 15
shot 10-recitations.png
dump_ui recitations
grep -o 'text="[^"]*"' ui-recitations.xml | sed 's/text="//;s/"$//' | grep -v '^$' > 11-recitations-text.txt
grep -c 'كاسب' 11-recitations-text.txt > 12-kaseb-listed.txt
grep -c 'محمد أحمد حسن' 11-recitations-text.txt > 13-hassan-listed.txt
echo "kaseb in list: $(cat 12-kaseb-listed.txt), hassan in list: $(cat 13-hassan-listed.txt)"

# 2. أحمد كاسب — play and prove it
echo "== أحمد كاسب =="
open "tab=recitations&play=$KASEB"; sleep 14
shot 20-kaseb-player.png
dump_ui kaseb
grep -o 'text="[^"]*"' ui-kaseb.xml | sed 's/text="//;s/"$//' | grep -v '^$' > 21-kaseb-text.txt
ms 22-kaseb-ms-1.txt; sleep 8; ms 23-kaseb-ms-2.txt
state 22-kaseb-ms-1.txt > 24-kaseb-state-1.txt
state 23-kaseb-ms-2.txt > 25-kaseb-state-2.txt
cat 24-kaseb-state-1.txt; echo "-- 8s later"; cat 25-kaseb-state-2.txt
adb logcat -d | grep -iE 'way2quran|\.mp3|ExoPlayer|MediaPlayer|ERR_|MediaCodec' | tail -60 > 26-kaseb-log.txt

# 3. محمد أحمد حسن — play and prove it
echo "== محمد أحمد حسن =="
adb logcat -c || true
open "tab=recitations&play=$HASSAN"; sleep 14
shot 30-hassan-player.png
dump_ui hassan
grep -o 'text="[^"]*"' ui-hassan.xml | sed 's/text="//;s/"$//' | grep -v '^$' > 31-hassan-text.txt
ms 32-hassan-ms-1.txt; sleep 8; ms 33-hassan-ms-2.txt
state 32-hassan-ms-1.txt > 34-hassan-state-1.txt
state 33-hassan-ms-2.txt > 35-hassan-state-2.txt
cat 34-hassan-state-1.txt; echo "-- 8s later"; cat 35-hassan-state-2.txt
adb logcat -d | grep -iE 'way2quran|\.mp3|ExoPlayer|MediaPlayer|ERR_|MediaCodec' | tail -60 > 36-hassan-log.txt

adb logcat -d > logcat.txt || true
echo done
