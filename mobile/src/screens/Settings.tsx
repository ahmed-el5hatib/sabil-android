import { useEffect, useMemo, useRef, useState } from 'react'
import { TAFSIR_BOOKS } from '@core/src/shared/library-core'
import { humanBytes } from '@core/src/shared/numerals'
import { computePrayerTimes, findPrayerCity, formatPrayerClock, PRAYER_CITIES } from '@core/src/shared/prayer'
import { THEME_OPTIONS } from '@core/src/shared/settings'
import type { Settings } from '@core/src/shared/types'
import { Ltr, Num } from '@core/src/renderer/src/components/Num'
import {
  canCheckUpdate,
  checkForUpdate,
  exportBackupJson,
  importBackupJson,
  onUpdateResult,
  type UpdateStatus
} from '../api'
import { downloadsTotalBytes } from '../downloads'
import { copyToClipboard } from '../storage'
import { clearThumbCache, thumbCacheBytes } from '../thumbs'

interface Props {
  settings: Settings
  version: string
  onSettings: (patch: Partial<Settings>) => Promise<void>
  onRestored?: () => void
}

export default function SettingsScreen({ settings, version, onSettings, onRestored }: Props): React.JSX.Element {
  const [checking, setChecking] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateStatus | null>(null)
  const [diagCopied, setDiagCopied] = useState(false)
  const [thumbBytes, setThumbBytes] = useState(() => thumbCacheBytes())
  const [dlBytes] = useState(() => downloadsTotalBytes())
  const [cacheNote, setCacheNote] = useState<string | null>(null)
  const [backupPasteOpen, setBackupPasteOpen] = useState(false)
  const [backupText, setBackupText] = useState('')
  const [backupNote, setBackupNote] = useState<string | null>(null)
  const [backupErr, setBackupErr] = useState<string | null>(null)
  const [batteryOk, setBatteryOk] = useState<boolean>(() =>
    window.SabilNative?.isIgnoringBatteryOptimizations?.() ?? true
  )
  const [exactOk, setExactOk] = useState<boolean>(() =>
    window.SabilNative?.canScheduleExactAlarms?.() ?? true
  )
  const [testNote, setTestNote] = useState<string>('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const refreshBattery = (): void => {
      if (window.SabilNative?.isIgnoringBatteryOptimizations) {
        setBatteryOk(Boolean(window.SabilNative.isIgnoringBatteryOptimizations()))
      }
      if (window.SabilNative?.canScheduleExactAlarms) {
        setExactOk(Boolean(window.SabilNative.canScheduleExactAlarms()))
      }
    }
    window.addEventListener('focus', refreshBattery)
    document.addEventListener('visibilitychange', refreshBattery)
    return () => {
      window.removeEventListener('focus', refreshBattery)
      document.removeEventListener('visibilitychange', refreshBattery)
    }
  }, [])

  const prayerCity = useMemo(() => findPrayerCity(settings.prayerCityId), [settings.prayerCityId])
  const prayerPreview = useMemo(
    () =>
      computePrayerTimes(new Date(), prayerCity, {
        method: settings.prayerMethod ?? 'auto',
        madhhab: settings.prayerMadhhab ?? 'shafi'
      }),
    [prayerCity, settings.prayerMethod, settings.prayerMadhhab]
  )

  const exportBackup = async (asCopy: boolean): Promise<void> => {
    setBackupNote(null)
    setBackupErr(null)
    try {
      const raw = exportBackupJson()
      if (asCopy) {
        const ok = await copyToClipboard(raw)
        if (ok) setBackupNote('✓ اتنسخت النسخة الاحتياطية في الحافظة. احفظها في ملاحظة أو ملف آمن.')
        else setBackupErr('مقدرناش ننسخ النسخة الاحتياطية تلقائيًا.')
        return
      }
      const fileName = `sabil-backup-${new Date().toISOString().slice(0, 10)}.json`
      if (window.SabilNative?.saveBackupFile) {
        const resRaw = window.SabilNative.saveBackupFile(raw, fileName)
        const res = JSON.parse(resRaw) as { ok?: boolean; path?: string; error?: string }
        if (res.ok) {
          setBackupNote('✓ اتحفظ ملف النسخة الاحتياطية في مجلد التنزيلات.')
        } else {
          setBackupErr(res.error ?? 'تعذر حفظ ملف النسخة الاحتياطية.')
        }
        return
      }
      const blob = new Blob([raw], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      setBackupNote('✓ اتجهّز ملف النسخة الاحتياطية.')
    } catch {
      setBackupErr('تعذر إنشاء النسخة الاحتياطية.')
    }
  }

  const restoreFromRaw = (raw: string): void => {
    setBackupNote(null)
    setBackupErr(null)
    const res = importBackupJson(raw)
    if (res.ok) {
      setBackupNote('✓ تم استعادة بياناتك بنجاح.')
      setBackupPasteOpen(false)
      setBackupText('')
      onRestored?.()
    } else {
      setBackupErr(res.error)
    }
  }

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
        <h2 className="card-title">الشكل والثيمات</h2>
        <p className="muted small" style={{ margin: '0 0 8px' }}>
          اختار السمة المريحة لعينك — تتغيّر فورًا في التطبيق وشريط النظام.
        </p>
        <div className="theme-grid" role="radiogroup" aria-label="سمات التطبيق">
          {THEME_OPTIONS.map((t) => {
            const active = settings.theme === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`theme-card${active ? ' active' : ''}`}
                onClick={() => void onSettings({ theme: t.id })}
              >
                <div className="theme-swatches" aria-hidden="true">
                  <span className="theme-dot" style={{ background: t.bg }} />
                  <span className="theme-dot" style={{ background: t.bar }} />
                  <span className="theme-dot" style={{ background: t.accent }} />
                </div>
                <span className="theme-name">
                  {active ? '✓ ' : ''}
                  {t.name}
                </span>
                <span className="theme-note">{t.note}</span>
              </button>
            )
          })}
        </div>
      </article>

      <article className="card">
        <h2 className="card-title">القراءة والمصحف</h2>
        <div className="setting-row">
          <div>
            <div>تعليم صفحة الختمة تلقائياً</div>
            <div className="muted small">
              لو قرأت صفحة في المصحف ثم قلبت للصفحة اللي بعدها، تتسجّل تلقائي في ختمتك الحالية.
            </div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.autoKhatma !== false}
              onChange={(event) => void onSettings({ autoKhatma: event.target.checked })}
            />
            {settings.autoKhatma !== false ? 'مفعّل' : 'مقفول'}
          </label>
        </div>

        <div className="setting-row">
          <div>
            <div>التفسير الافتراضي جوّه المصحف</div>
            <div className="muted small">الميسّر والسعدي وابن كثير متاحين أوفلاين بدون إنترنت.</div>
          </div>
          <div className="chips">
            {TAFSIR_BOOKS.map((book) => (
              <button
                key={book.id}
                type="button"
                className={`chip${(settings.tafsirBook ?? 'tafsir-muyassar') === book.id ? ' active' : ''}`}
                onClick={() => void onSettings({ tafsirBook: book.id })}
              >
                {book.shortName}
              </button>
            ))}
          </div>
        </div>
      </article>

      <article className="card">
        <h2 className="card-title">مواقيت الصلاة (أوفلاين)</h2>
        <div className="setting-row">
          <div>
            <div>المدينة</div>
            <div className="muted small">
              الفجر <Num>{formatPrayerClock(prayerPreview.fajr)}</Num> · المغرب{' '}
              <Num>{formatPrayerClock(prayerPreview.maghrib)}</Num>
            </div>
          </div>
          <select
            className="input"
            value={prayerCity.id}
            onChange={(e) => void onSettings({ prayerCityId: e.target.value })}
            aria-label="المدينة"
          >
            {PRAYER_CITIES.map((city) => (
              <option key={city.id} value={city.id}>
                {city.name} — {city.country}
              </option>
            ))}
          </select>
        </div>

        <div className="setting-row">
          <div>طريقة الحساب</div>
          <div className="chips">
            {([
              ['auto', 'تلقائي'],
              ['egypt', 'الهيئة المصرية'],
              ['makkah', 'أم القرى'],
              ['mwl', 'رابطة العالم'],
              ['karachi', 'كراتشي']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${(settings.prayerMethod ?? 'auto') === id ? ' active' : ''}`}
                onClick={() => void onSettings({ prayerMethod: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div>مذهب العصر</div>
          <div className="chips">
            {([
              ['shafi', 'الجمهور'],
              ['hanafi', 'الحنفي']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${(settings.prayerMadhhab ?? 'shafi') === id ? ' active' : ''}`}
                onClick={() => void onSettings({ prayerMadhhab: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </article>

      <article className="card">
        <h2 className="card-title">النسخة الاحتياطية</h2>
        <p className="about-note">
          احفظ ختماتك وقوائمك والمفضلة والتدبّرات وسجل الورد والإعدادات في ملف أو نص واحد واستعدها على أي جهاز — من غير
          حساب ولا سيرفر.
        </p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="primary small" onClick={() => void exportBackup(true)}>
            نسخ النسخة الاحتياطية
          </button>
          <button type="button" className="ghost-button small" onClick={() => void exportBackup(false)}>
            تنزيل ملف
          </button>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => fileInputRef.current?.click()}
          >
            استعادة من ملف
          </button>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => setBackupPasteOpen((v) => !v)}
          >
            استعادة باللصق
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              void file.text().then(restoreFromRaw)
            }}
          />
        </div>
        {backupPasteOpen ? (
          <div className="m-backup-box">
            <textarea
              className="ayah-note-input"
              rows={4}
              value={backupText}
              placeholder="الصق نص النسخة الاحتياطية هنا…"
              onChange={(e) => setBackupText(e.target.value)}
            />
            <button
              type="button"
              className="primary small"
              disabled={!backupText.trim()}
              onClick={() => restoreFromRaw(backupText)}
            >
              تأكيد الاستعادة
            </button>
          </div>
        ) : null}
        {backupNote ? <p className="notice">{backupNote}</p> : null}
        {backupErr ? <p className="notice error">{backupErr}</p> : null}
      </article>

      <article className="card">
        <h2 className="card-title">التنبيهات والتطبيق مقفول</h2>
        <div className="setting-row">
          <div>
            <div>منبهات دقيقة</div>
            <div className="muted small">
              {exactOk
                ? '✓ أندرويد بيسمح بمنبهات دقيقة — الأذان والتذكير بيوصلوا في وقتهم والتطبيق مقفول.'
                : 'من غير الإذن ده أندرويد بيأخّر التنبيه أو ميجيبوش خالص لما التطبيق مقفول.'}
            </div>
          </div>
          {!exactOk ? (
            <button
              type="button"
              className="primary small"
              onClick={() => {
                window.SabilNative?.requestExactAlarmPermission?.()
              }}
            >
              اسمح بالمنبهات
            </button>
          ) : null}
        </div>
        <div className="setting-row">
          <div>
            <div>جرّب التنبيه بنفسك</div>
            <div className="muted small">
              هيوصل تنبيه بعد دقيقة. اقفل التطبيق من قائمة التطبيقات واقفل الشاشة، ولو التنبيه وصل يبقى كل حاجة مظبوطة.
            </div>
            {testNote ? <div className="muted small">✓ {testNote}</div> : null}
          </div>
          <button
            type="button"
            className="small"
            onClick={() => {
              window.SabilNative?.scheduleTestAlarm?.(60)
              setTestNote('اتظبط على دقيقة من دلوقتي — اقفل التطبيق دلوقتي.')
            }}
          >
            ابعت تنبيه بعد دقيقة
          </button>
        </div>
        {!batteryOk && window.SabilNative?.requestIgnoreBatteryOptimizations ? (
          <div className="setting-row">
            <div>
              <div>استثناء من توفير البطارية</div>
              <div className="muted small">بيخلي النظام ما يقفلش التطبيق في الليل.</div>
            </div>
            <button
              type="button"
              className="small"
              onClick={() => {
                window.SabilNative?.requestIgnoreBatteryOptimizations?.()
              }}
            >
              استثنِ التطبيق
            </button>
          </div>
        ) : null}
      </article>

      <article className="card">
        <h2 className="card-title">التشغيل والتخزين</h2>
        {window.SabilNative?.isIgnoringBatteryOptimizations ? (
          <div className="setting-row">
            <div>
              <div>ثبات التشغيل في الخلفية (البطارية)</div>
              <div className="muted small">
                {batteryOk
                  ? '✓ التطبيق مستثنى من قيود البطارية — الإذاعة والتلاوات والأذان تعمل بثبات والشاشة مقفولة.'
                  : 'بعض الهواتف بتفصل الصوت أو الإذاعة بعد ٢٠ ثانية لو البطارية مقيّدة. استثنِ تطبيق «سبيل» من توفير البطارية (بلا قيود).'}
              </div>
            </div>
            {!batteryOk ? (
              <button
                type="button"
                className="primary small"
                onClick={() => {
                  window.SabilNative?.openBatteryOptimizationSettings?.()
                }}
              >
                إلغاء القيود
              </button>
            ) : null}
          </div>
        ) : null}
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
          <li>الأذكار والأدعية من «حصن المسلم» (<Ltr>rn0x/Adhkar-json</Ltr>) بمرجع كل نص.</li>
          <li>
            صحيح البخاري وصحيح مسلم في المكتبة من <Ltr>fawazahmed0/hadith-api</Ltr>، ورياض الصالحين وبلوغ المرام
            والأدب المفرد والأربعون النووية من <Ltr>AhmedBaset/hadith-json</Ltr>، والتفسير الميسّر والسعدي وابن كثير
            من <Ltr>spa5k/tafsir_api</Ltr> — كلها مدمجة أوفلاين بالكامل.
          </li>
          <li>
            التلاوات من <Ltr>mp3quran.net</Ltr>، والدورات الصوتية المباشرة من <Ltr>archive.org</Ltr>، والدروس من قنوات
            المشايخ الرسمية.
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
