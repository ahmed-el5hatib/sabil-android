import { useState } from 'react'
import type { AppState, Settings, ToolState } from '../../../shared/types'
import { arabicError, errorDetail, humanBytes } from '../lib/format'
import { updateText, useUpdate } from './UpdateLine'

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
  const [update, installUpdate] = useUpdate()
  const { settings, tools } = state
  const [installing, setInstalling] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ tool: string; received: number; total: number | null } | null>(null)
  const [toolError, setToolError] = useState<string | null>(null)
  const [toolRaw, setToolRaw] = useState<string | null>(null)

  /** Bring the download engine up to date without naming it on screen. */
  const setup = async (): Promise<void> => {
    setInstalling('setup')
    setToolError(null)
    const off = window.sabil.onToolProgress(setProgress)
    try {
      let next = await window.sabil.installTool('ytdlp').catch(() => null)
      if (next) onTools(next)
      next = await window.sabil.installTool('ffmpeg').catch(() => null)
      if (next) onTools(next)
    } catch (err) {
      setToolError(arabicError(String(err)))
      setToolRaw(String(err))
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
        <h2 className="card-title">الشكل</h2>
        <div className="setting-row">
          <div>
            <div>الوضع</div>
            <div className="muted small">الكريمي هو الافتراضي. الغامق موجود لو تحبه.</div>
          </div>
          <div className="chips">
            {([
              ['cream', 'كريمي'],
              ['dark', 'غامق'],
              ['system', 'حسب النظام']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${settings.theme === id ? ' active' : ''}`}
                onClick={() => void onSettings({ theme: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title">التنزيل</h2>

        {!state.tools.ytdlp.available || !state.tools.ffmpeg.available ? (
          <div className="notice">
            <p>
              التنزيل مش جاهز على الجهاز ده لسه. {installing ? 'بنجهّزه دلوقتي…' : 'دوس جهّزه وهيتظبط لوحده.'}
            </p>
            <div className="row">
              <button type="button" className="ghost-button small" disabled={installing !== null} onClick={() => void setup()}>
                {installing ? 'بنجهّز…' : 'جهّزه'}
              </button>
            </div>
            {progress ? (
              <p className="muted small">
                {humanBytes(progress.received)}
                {progress.total ? ` من ${humanBytes(progress.total)}` : ''}
              </p>
            ) : null}
            {toolError ? (
              <details>
                <summary>التفاصيل</summary>
                <pre className="tech-block">{errorDetail(toolRaw ?? '')}</pre>
              </details>
            ) : null}
          </div>
        ) : null}

        <div className="setting-row">
          <div>
            <div>مكان التنزيل</div>
            <div className="muted small path">{settings.downloadDir}</div>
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
        <h2 className="card-title">التحديث</h2>
        <div className="setting-row">
          <div>{updateText(update)}</div>
          {update.status === 'ready' ? (
            <button type="button" className="btn primary" onClick={installUpdate}>
              أعد التشغيل
            </button>
          ) : null}
        </div>
        {update.status === 'portable' ? (
          <button
            type="button"
            className="link"
            onClick={() => void window.sabil.openExternal('https://github.com/ahmed-el5hatib/sabil-app/releases/latest')}
          >
            نزّل المثبت
          </button>
        ) : null}
      </div>

      <div className="card">
        <h2 className="card-title">عن التطبيق</h2>
        <div className="setting-row">
          <div>سبيل</div>
          <span className="muted small">نسخة {state.version}</span>
        </div>
        <p className="about-note">
          سَبيل صدقةٌ جارية، نبتغي به الأجر من الله. مجاني، لا يحتاج إلى حساب ولا إلى
          خادم، وكل شيء فيه على جهازك. شفرته مفتوحة، ومصادر النص والتلاوة والخطوط
          مبيَّنة في الداخل.
        </p>
        <p className="muted small">
          نص القرآن من مشروع تنزيل (بترخيص CC BY 3.0، من غير تعديل)، وبيانات الصفحات
          والأجزاء من ملفهم. الأذكار والأدعية من حصن المسلم. صفحات المصحف على ترتيب
          مصحف المدينة، وتقسيم السطور جوه الصفحة من عندنا مش من النسخة المطبوعة.
          الخط القرآني Amiri Quran (بترخيص SIL OFL)، والخط المقصود على المدى الطويل
          KFGQPC، وبيتبدّل من غير ما يتغيّر النص. التلاوات من mp3quran.net،
          بتتسمع وتتنزّل من عندهم وقت التشغيل، ومش متضمّنة في التطبيق.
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
