/**
 * About: the sentence he asked for, then what this build does and does not do,
 * then where every piece of content comes from. Dignified, short, no preaching.
 */
export default function About({ version }: { version: string }): React.JSX.Element {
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
        <h2 className="card-title">اللي لسه جاي</h2>
        <ul className="about-list">
          <li>المصحف على الموبايل.</li>
          <li>الصوت في الخلفية، وتنزيل التلاوات على مساحة الموبايل.</li>
          <li>التحديث من جوه التطبيق، زي نسخة الكمبيوتر.</li>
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
