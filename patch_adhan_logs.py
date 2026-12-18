p='/tmp/sabil-app/mobile/android/app/src/main/java/app/sabil/mobile/AdhanService.java'
s=open(p,encoding='utf-8').read()
if 'private static final String TAG' not in s:
    anchor='  private MediaPlayer player;'
    s=s.replace(anchor, '  private static final String TAG = "SabilAdhan";\n'+anchor, 1)
old='''        public boolean onError(MediaPlayer mp, int what, int extra) {
          stopAdhan();
          return true;
        }'''
new='''        public boolean onError(MediaPlayer mp, int what, int extra) {
          Log.e(TAG, "adhan player error what=" + what + " extra=" + extra + " file=" + fileName);
          stopAdhan();
          return true;
        }'''
if 'adhan player error' not in s:
    assert old in s, "onError anchor missing"
    s=s.replace(old,new,1)
old2='''      ringing = true;
      player.start();'''
new2='''      ringing = true;
      player.start();
      Log.i(TAG, "adhan playing file=" + fileName + " durationMs=" + player.getDuration());'''
if 'adhan playing file=' not in s:
    assert old2 in s, "start anchor missing"
    s=s.replace(old2,new2,1)
old3='''    } catch (Exception ignored) {
      stopAdhan();
    }
  }'''
new3='''    } catch (Exception failed) {
      Log.e(TAG, "adhan playback failed for " + fileName, failed);
      stopAdhan();
    }
  }'''
if 'adhan playback failed for' not in s:
    assert old3 in s, "catch anchor missing"
    s=s.replace(old3,new3,1)
old4='''  private void stopAdhan() {
    ringing = false;'''
new4='''  private void stopAdhan() {
    Log.i(TAG, "adhan stopped after " + (startedAtMs > 0 ? (System.currentTimeMillis() - startedAtMs) : 0) + "ms");
    ringing = false;'''
if 'adhan stopped after' not in s:
    assert old4 in s, "stop anchor missing"
    s=s.replace(old4,new4,1)
open(p,'w',encoding='utf-8').write(s)
print("logging present:", 'adhan playing file=' in s, 'adhan playback failed for' in s, 'adhan stopped after' in s)
