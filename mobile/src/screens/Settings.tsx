import { useEffect, useState } from 'react'
import { humanBytes } from '@core/src/shared/numerals'
import type { Settings } from '@core/src/shared/types'
import { Ltr, Num } from '@core/src/renderer/src/components/Num'
import { canCheckUpdate, checkForUpdate, onUpdateResult, type UpdateStatus } from '../api'
import { downloadsTotalBytes } from '../downloads'
import { copyToClipboard } from '../storage'
import { clearThumbCache, thumbCacheBytes } from '../thumbs'

interface Props {
  settings: Settings
  version: string
  onSettings: (patch: Partial<Settings>) => Promise<void>
}

export default function SettingsScreen({ settings, version, onSettings }: Props): React.JSX.Element {
  const [checking, setChecking] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateStatus | null>(null)
  const [diagCopied, setDiagCopied] = useState(false)
  const [thumbBytes, setThumbBytes] = useState(() => thumbCacheBytes())
  const [dlBytes] = useState(() => downloadsTotalBytes())
  const [cacheNote, setCacheNote] = useState<string | null>(null)

  const diagnostics = window.SabilNative?.diagnostics?.() ?? null
  const playbackOk = window.SabilNative?.playbackFromServer?.() ?? true

  useEffect(
    () =>
      onUpdateResult((status) => {
        setChecking(false)
        setUpdateResult(status)
      }),
    []
  )

  const runUpdateCheck = (): void => {
    setChecking(true)
    setUpdateResult(null)
    checkForUpdate()
  }

  const copyDiag = async (): Promise<void> => {
    if (!diagnostics) return
    const ok = await copyToClipboard(diagnostics)
    setDiagCopied(ok)
    if (ok) window.setTimeout(() => setDiagCopied(false), 2000)
  }

  return (
    <section className="page settings">
      <header className="page-head">
        <div>
          <h1 className="display">الإعدادات</h1>
          <p className="muted">كل حاجة هنا محفوظة على الموبايل، مفيش حساب ومفيش سيرفر.</p>
        </div>
      </header>

      <article className="card">
        <h2 className="card-title">الشكل</h2>
        <div className="setting-row">
          <div>
            <div>الوضع</div>
            <div className="muted small">الكريمي هو الافتراضي، والغامق موجود للقراءة بالليل.</div>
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
      </article>

      <article className="card">
        <h2 className="card-title">التشغيل والتخزين</h2>
        <div className="setting-row">
          <div>
            <div>صوت بس افتراضياً</div>
            <div className="muted small">تقدر تغيّر ده من المشغل في أي وقت.</div>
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
            <div>مساحة المنزّل</div>
            <div className="muted small">
              <Num>{humanBytes(dlBytes) || '٠ بايت'}</Num>
            </div>
          </div>
        </div>

        <div className="setting-row">
          <div>
            <div>الصور المصغّرة المخزّنة</div>
            <div className="muted small">
              <Num>{humanBytes(thumbBytes) || '٠ بايت'}</Num>
            </div>
          </div>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => {
              clearThumbCache()
              setThumbBytes(0)
              setCacheNote('اتمسحت ذاكرة الصور المصغّرة.')
            }}
          >
            امسح الكاش
          </button>
        </div>
        {cacheNote ? <p className="muted small">{cacheNote}</p> : null}
      </article>

      <article className="card">
        <h2 className="card-title">التحديث</h2>
        <p className="about-note">
          التطبيق بيسأل عن الإصدارات الجديدة من مستودع أندرويد (<Ltr>sabil-android</Ltr>) وينزّل التحديث الموقّع بنفس
          المفتاح. مفيش أي بيانات بتتبعت من الجهاز.
        </p>
        {canCheckUpdate() ? (
          <>
            <button type="button" className="ghost-button small" onClick={runUpdateCheck} disabled={checking}>
              {checking ? 'بيتحقق…' : 'تحقق من التحديث'}
            </button>
            {updateResult ? (
              <p className="muted small" style={{ marginTop: 8 }}>
                {updateResult.status === 'available' ? (
                  <>
                    فيه نسخة <Ltr>{updateResult.version ?? ''}</Ltr>. {updateResult.notes ?? ''}
                  </>
                ) : updateResult.status === 'latest' ? (
                  'إنت على آخر نسخة.'
                ) : (
                  (updateResult.message ?? 'مش عارف يتحقق دلوقتي.')
                )}
              </p>
            ) : null}
          </>
        ) : (
          <p className="muted small">التحقق من التحديث بيشتغل على جهاز أندرويد.</p>
        )}
      </article>

      <article className="card">
        <h2 className="card-title">عن التطبيق والمصادر</h2>
        <div className="setting-row">
          <div>سبيل (أندرويد)</div>
          <span className="muted small">
            نسخة <Ltr>{version}</Ltr>
          </span>
        </div>
        <p className="about-note">
          سَبيل صدقةٌ جارية، نبتغي به الأجر من الله. مجاني، لا يحتاج إلى حساب ولا إلى خادم، وكل شيء فيه على جهازك.
        </p>
        <ul className="about-list">
          <li>
            نص القرآن من مشروع تنزيل (ترخيص <Ltr>CC BY 3.0</Ltr>) من غير تعديل.
          </li>
          <li>
            الخط القرآني <Ltr>Amiri Quran</Ltr> وخطوط <Ltr>Cairo</Ltr> و<Ltr>Aref Ruqaa</Ltr> (ترخيص{' '}
            <Ltr>SIL OFL</Ltr>).
          </li>
          <li>الأذكار والأدعية من «حصن المسلم» بمرجع كل نص.</li>
          <li>
            التلاوات من <Ltr>mp3quran.net</Ltr>، والدروس من قنوات المشايخ الرسمية.
          </li>
          <li>
            النواة المشتركة من مستودع <Ltr>sabil-app</Ltr>، وكود التطبيق تحت رخصة <Ltr>MIT</Ltr>.
          </li>
        </ul>
      </article>

      <article className="card">
        <h2 className="card-title">تشخيص</h2>
        {!playbackOk ? (
          <p className="notice error">التطبيق فاتح من النسخة الاحتياطية؛ التشغيل ممكن يتأثر.</p>
        ) : null}
        <pre className="m-diag" dir="ltr">
          {diagnostics ?? 'بيئة معاينة — التشخيص الأصلي يظهر على جهاز أندرويد.'}
        </pre>
        {diagnostics ? (
          <button type="button" className="ghost-button small" onClick={() => void copyDiag()}>
            {diagCopied ? 'اتنسخ' : 'انسخ التشخيص'}
          </button>
        ) : null}
      </article>
    </section>
  )
}
