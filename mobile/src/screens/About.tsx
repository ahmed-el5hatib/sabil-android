import { useEffect, useState } from 'react'
import { canCheckUpdate, checkForUpdate, onUpdateResult, type UpdateStatus } from '../api'

/**
 * About: the sentence he asked for, then what this build does and does not do,
 * then the update check, then where every piece of content comes from.
 * Dignified, short, no preaching.
 */
export default function About({ version }: { version: string }): React.JSX.Element {
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<UpdateStatus | null>(null)
  const [diagnostics, setDiagnostics] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const playbackOk = window.SabilNative?.playbackFromServer?.() ?? true

  useEffect(
    () =>
      onUpdateResult((status) => {
        setChecking(false)
        setResult(status)
      }),
    []
  )

  useEffect(() => {
    setDiagnostics(window.SabilNative?.diagnostics?.() ?? null)
  }, [])

  /** So the next report from him is specific, without a debugger. */
  const copyDiagnostics = async (): Promise<void> => {
    if (!diagnostics) return
    try {
      await navigator.clipboard.writeText(diagnostics)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const check = (): void => {
    setChecking(true)
    setResult(null)
    checkForUpdate()
  }

  return (
    <section className="page about">
      <header className="page-head">
        <div>
          <h1 className="display">عن التطبيق</h1>
        </div>
      </header>

      <article className="card">
        <p className="about-note">
          سَبيل صدقةٌ جارية، نبتغي به الأجر من الله. مجاني، لا يحتاج إلى حساب ولا إلى خادم، وكل شيء فيه على جهازك.
          شفرته مفتوحة، ومصادر النص والتلاوة والخطوط مبيَّنة في الداخل.
        </p>
      </article>

      <article className="card">
        <h2 className="card-title">النسخة دي</h2>
        <ul className="about-list">
          <li>ورد اليوم: آية وذكر ودعاء، بيتغيّروا لوحدهم كل يوم، من غير إنترنت.</li>
          <li>دعاء بالموقف، والأدعية بمراجعها.</li>
          <li>كتالوج الدروس: الأقسام والمشايخ والسلاسل، من غير إنترنت.</li>
          <li>الدروس نفسها بتفتح على يوتيوب، وده محتاج إنترنت.</li>
          <li>مفيش حساب ولا سيرفر، وكل حاجة محفوظة على الموبايل نفسه.</li>
        </ul>
      </article>

      <article className="card">
        <h2 className="card-title">التحديث</h2>
        <p className="about-note">
          التطبيق بيسأل جيتهب لو فيه نسخة أحدث، وبيقوّلك اللي اتغيّر، وينزّلها ويسلّمها لمثبّت أندرويد. الإنترنت
          بيتستخدم في الحاجة دي بس: سؤال ونزول التحديث. مفيش أي بيانات بتتبعت من الجهاز.
        </p>
        {canCheckUpdate() ? (
          <>
            <button type="button" className="ghost-button small" onClick={check} disabled={checking}>
              {checking ? 'بيتحقق…' : 'تحقق من التحديث'}
            </button>
            {result ? (
              <p className="muted small update-line">
                {result.status === 'available'
                  ? `فيه نسخة ${result.version}. ${result.notes ?? ''}`
                  : result.status === 'latest'
                    ? 'إنت على آخر نسخة.'
                    : (result.message ?? 'مش عارف يتحقق دلوقتي.')}
              </p>
            ) : null}
          </>
        ) : (
          <p className="muted small update-line">التحقق من التحديث بيشتغل على الموبايل.</p>
        )}
      </article>

      <article className="card">
        <h2 className="card-title">تشخيص</h2>
        {playbackOk ? null : (
          <p className="m-player-note m-warn">
            التطبيق فتح من النسخة المحفوظة جوه الملف، وفي الحالة دي التشغيل جوه التطبيق مش شغال.
          </p>
        )}
        <pre className="m-diag" dir="ltr">
          {diagnostics ?? 'مفيش سطور لسه.'}
        </pre>
        <button type="button" className="ghost-button small" onClick={() => void copyDiagnostics()}>
          {copied ? 'اتنسخ' : 'انسخ التشخيص'}
        </button>
      </article>

      <article className="card">
        <h2 className="card-title">اللي لسه جاي</h2>
        <ul className="about-list">
          <li>المصحف على الموبايل.</li>
          <li>الصوت في الخلفية، وتنزيل التلاوات على مساحة الموبايل.</li>
        </ul>
      </article>

      <article className="card">
        <h2 className="card-title">المصادر</h2>
        <ul className="about-list">
          <li>الأذكار والأدعية: من «حصن المسلم»، والمرجع مكتوب مع كل نص.</li>
          <li>السلاسل والدروس: من كتالوج القنوات، والمحتوى ملك أصحابه وبيتفرج عليه من عندهم.</li>
          <li>الخطوط: Cairo وAref Ruqaa وAmiri Quran، برخصة SIL Open Font License.</li>
          <li>النص القرآني في نسخة المصحف: من مشروع تنزيل، برخصة CC BY 3.0.</li>
          <li>كود التطبيق تحت رخصة MIT.</li>
        </ul>
      </article>

      <p className="muted small">نسخة {version}</p>
    </section>
  )
}
