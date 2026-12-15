import { useState } from 'react'
import type { AppState, Settings, ToolState } from '../../../shared/types'
import { arabicError, humanBytes } from '../lib/format'

interface Props {
  state: AppState
  onSettings: (patch: Partial<Settings>) => Promise<void>
  onTools: (tools: ToolState) => void
}

const QUALITIES: Array<{ id: Settings['quality']; label: string }> = [
  { id: 'best', label: 'أفضل جودة' },
  { id: '1080', label: 'حتى 1080p' },
  { id: '720', label: 'حتى 720p' },
  { id: '480', label: 'حتى 480p' }
]

export default function SettingsPanel({ state, onSettings, onTools }: Props): React.JSX.Element {
  const { settings, tools } = state
  const [installing, setInstalling] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ tool: string; received: number; total: number | null } | null>(null)
  const [toolError, setToolError] = useState<string | null>(null)

  const install = async (which: 'ytdlp' | 'ytdlp-newest' | 'ffmpeg'): Promise<void> => {
    setInstalling(which)
    setToolError(null)
    const off = window.sabil.onToolProgress(setProgress)
    try {
      const next = await window.sabil.installTool(which)
      onTools(next)
    } catch (err) {
      setToolError(arabicError(String(err)))
    } finally {
      off()
      setInstalling(null)
      setProgress(null)
    }
  }

  const pickFolder = async (): Promise<void> => {
    const folder = await window.sabil.chooseFolder()
    if (folder) await onSettings({ downloadDir: folder })
  }

  return (
    <section className="page settings">
      <header className="page-head">
        <div>
          <h1 className="display">الإعدادات</h1>
          <p className="muted">كل حاجة هنا محفوظة على الجهاز، مفيش حساب ومفيش سيرفر.</p>
        </div>
      </header>

      <div className="card">
        <h2 className="card-title">التنزيل</h2>

        <div className="setting-row">
          <div>
            <div>مكان التنزيل</div>
            <div className="muted small clamp">{settings.downloadDir}</div>
          </div>
          <button type="button" className="ghost-button small" onClick={() => void pickFolder()}>
            تغيير
          </button>
        </div>

        <div className="setting-row">
          <div>الجودة الافتراضية</div>
          <div className="chips">
            {QUALITIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip${settings.quality === item.id ? ' active' : ''}`}
                onClick={() => void onSettings({ quality: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div>
            <div>صوت بس افتراضياً</div>
            <div className="muted small">ينطبق على التنزيل وعلى المشغل. تقدر تغيّره من الشاشة نفسها.</div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.audioOnly}
              onChange={(event) => void onSettings({ audioOnly: event.target.checked })}
            />
            {settings.audioOnly ? 'مفعّل' : 'مقفول'}
          </label>
        </div>

        <div className="setting-row">
          <div>
            <div>المقاطع القصيرة في دروس</div>
            <div className="muted small">
              مقفول افتراضياً: تاب الفيديوهات مش بيجيب الشورتس. لو فتحته بيجيبها كمان.
            </div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.showShorts}
              onChange={(event) => void onSettings({ showShorts: event.target.checked })}
            />
            {settings.showShorts ? 'بتظهر' : 'مقفولة'}
          </label>
        </div>

        <p className="muted small">
          التنزيل للاستخدام الشخصي. المحتوى ملك أصحابه، والتطبيق مش بيعيد نشره ولا بيوزّعه.
        </p>
      </div>

      <div className="card">
        <h2 className="card-title">أدوات التنزيل</h2>

        <div className="setting-row">
          <div>
            <div>yt-dlp</div>
            <div className="muted small">
              {tools.ytdlp.available
                ? `${tools.ytdlp.version ?? ''} — ${tools.ytdlp.how ?? ''}${
                    tools.ytdlp.trust === 'verified' ? ' (متأكد من البصمة)' : ''
                  }`
                : 'مش متثبت'}
            </div>
          </div>
          <div className="row">
            <button type="button" className="ghost-button small" disabled={installing !== null} onClick={() => void install('ytdlp')}>
              {installing === 'ytdlp' ? 'بيثبت…' : 'ثبّت'}
            </button>
            <button
              type="button"
              className="ghost-button small"
              disabled={installing !== null}
              onClick={() => void install('ytdlp-newest')}
            >
              {installing === 'ytdlp-newest' ? 'بيجيب…' : 'أحدث نسخة'}
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div>
            <div>ffmpeg</div>
            <div className="muted small">
              {tools.ffmpeg.available ? tools.ffmpeg.path : 'مش موجود — من غيره الدمج والتحويل لصوت mp3 مش هيشتغل'}
            </div>
          </div>
          {state.platform === 'win32' ? (
            <button type="button" className="ghost-button small" disabled={installing !== null} onClick={() => void install('ffmpeg')}>
              {installing === 'ffmpeg' ? 'بيثبت…' : 'ثبّت'}
            </button>
          ) : (
            <span className="muted small">من مدير الحزم عندك</span>
          )}
        </div>

        {progress ? (
          <p className="muted small">
            {progress.tool}: {humanBytes(progress.received)}
            {progress.total ? ` من ${humanBytes(progress.total)}` : ''}
          </p>
        ) : null}
        {toolError ? <p className="notice error">{toolError}</p> : null}

        <p className="muted small">
          الأدوات بتتنزّل من مصدرها الرسمي بإصدار مثبت، وبتتحقق من البصمة قبل ما تشتغل. أي ملف مش متحقق منه مش بيتشغّل.
        </p>
      </div>

      <div className="card">
        <h2 className="card-title">عن التطبيق</h2>
        <div className="setting-row">
          <div>سبيل</div>
          <span className="muted small">نسخة {state.version}</span>
        </div>
        <p className="muted small">
          النصوص: القرآن من api.alquran.cloud، والأذكار والأدعية من حصن المسلم. المحتوى المرئي بيفضل على يوتيوب،
          والتطبيق بيعرضه من عندهم.
        </p>
        <button
          type="button"
          className="link"
          onClick={() => void window.sabil.openExternal('https://github.com/ahmed-el5hatib/sabil-app')}
        >
          الريبو على GitHub
        </button>
      </div>
    </section>
  )
}
