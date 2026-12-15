import { useEffect, useState } from 'react'
import { count, fromArabicDigits, pageNumber } from '../lib/format'

interface Part {
  id: string
  name: string
  fromPage: number
  toPage: number
  read: number[]
}

interface Khatma {
  id: string
  name: string
  createdAt: number
  totalPages: number
  parts: Part[]
}

export default function KhatmaScreen(): React.JSX.Element {
  const [khatmas, setKhatmas] = useState<Khatma[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [parts, setParts] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [note, setNote] = useState<string | null>(null)

  const load = async (keep?: string | null): Promise<void> => {
    const next = (await window.sabil.khatmas()) as Khatma[]
    setKhatmas(next)
    const wanted = keep ?? selected
    setSelected(wanted && next.some((entry) => entry.id === wanted) ? wanted : (next[0]?.id ?? null))
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const khatma = khatmas.find((entry) => entry.id === selected) ?? null
  const read = khatma ? khatma.parts.reduce((sum, part) => sum + part.read.length, 0) : 0

  const create = async (): Promise<void> => {
    const created = (await window.sabil.khatmaCreate(name.trim() || 'ختمة', fromArabicDigits(parts) || 5, [])) as {
      khatmas: Khatma[]
    }
    setName('')
    setKhatmas(created.khatmas)
    setSelected(created.khatmas[0]?.id ?? null)
    setNote(null)
  }

  const markNext = async (part: Part): Promise<void> => {
    if (!khatma) return
    const next = Array.from({ length: part.toPage - part.fromPage + 1 }, (_, i) => part.fromPage + i).find(
      (page) => !part.read.includes(page)
    )
    if (!next) {
      setNote('الجزء ده خلص.')
      return
    }
    const data = (await window.sabil.khatmaPage(khatma.id, part.id, next, true)) as { khatmas: Khatma[] }
    setKhatmas(data.khatmas)
    setNote(`اتعلّمت صفحة ${pageNumber(next)}.`)
  }

  const showCode = async (part: Part): Promise<void> => {
    if (!khatma) return
    const value = (await window.sabil.khatmaCode(khatma.id, part.id)) as string | null
    setCode(value)
    setNote(
      value ? `كود الجزء ${pageNumber(part.fromPage)}–${pageNumber(part.toPage)}: ${count(value.length)} حرف.` : null
    )
  }

  const applyCode = async (): Promise<void> => {
    if (!khatma) return
    const result = (await window.sabil.khatmaApply(khatma.id, paste.trim())) as {
      error: string | null
      khatmas: Khatma[]
    }
    setKhatmas(result.khatmas)
    setPaste('')
    setNote(result.error ?? 'اتسجّل اللي في الكود على الجزء اللي بيخصه.')
  }

  return (
    <section className="page khatma">
      <header className="page-head">
        <h1 className="page-title">ختمة</h1>
        <p className="muted small">
          الختمة بتتقسم على أجزاء، وكل جزء ليه كود تبعته لصاحبه ويرجّعه لك. مفيش سيرفر: اللي بيتسجّل هو
          اللي اتعلّم بس.
        </p>
      </header>

      <div className="khatma-new">
        <input value={name} placeholder="اسم الختمة" onChange={(event) => setName(event.target.value)} />
        <label className="muted small">
          عدد الأجزاء
          <input
            className="parts-input"
            value={parts}
            placeholder="مثلاً خمسة"
            onChange={(event) => setParts(event.target.value.replace(/[^0-9٠-٩\s]/g, ''))}
          />
        </label>
        <button type="button" className="primary small" onClick={() => void create()}>
          ابدأ ختمة
        </button>
      </div>

      {khatmas.length === 0 ? (
        <div className="empty-card">
          <h2 className="card-title">إيه الختمة؟</h2>
          <p>
            المصحف ٦٠٤ صفحة. اكتب اسم الختمة وعدد الأجزاء، والتطبيق يقسّم الصفحات بينهم بالتساوي، ويطلع
            لكل جزء كود تبعته لصاحبه.
          </p>
        </div>
      ) : (
        <>
          <p className="muted small khatma-label">ختماتك</p>
          <div className="khatma-tabs" role="tablist">
            {khatmas.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`chip${entry.id === selected ? ' active' : ''}`}
                role="tab"
                aria-selected={entry.id === selected}
                onClick={() => {
                  setSelected(entry.id)
                  setCode(null)
                  setNote(null)
                }}
              >
                {entry.name}
              </button>
            ))}
          </div>

          {khatma ? (
            <>
              <div className="khatma-total">
                <span>
                  اتقرأ {count(read)} من {count(khatma.totalPages)} صفحة
                </span>
                <span className="part-bar">
                  <span style={{ width: `${Math.round((read / khatma.totalPages) * 100)}%` }} />
                </span>
              </div>
              <ul className="khatma-parts">
                {khatma.parts.map((part) => {
                  const total = part.toPage - part.fromPage + 1
                  const percent = Math.round((part.read.length / total) * 100)
                  return (
                    <li key={part.id}>
                      <div className="part-head">
                        <span className="part-name">{part.name}</span>
                        <span className="muted small">
                          صفحة {pageNumber(part.fromPage)}–{pageNumber(part.toPage)}
                        </span>
                        <span className="muted small">
                          {count(part.read.length)} من {count(total)}
                        </span>
                      </div>
                      <div className="part-bar">
                        <span style={{ width: `${percent}%` }} />
                      </div>
                      <div className="part-actions">
                        <button type="button" className="ghost-button small" onClick={() => void markNext(part)}>
                          علّمت صفحة
                        </button>
                        <button type="button" className="ghost-button small" onClick={() => void showCode(part)}>
                          كود الجزء
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>

              {code ? (
                <div className="code-box">
                  <textarea readOnly value={code} rows={3} onFocus={(event) => event.currentTarget.select()} />
                  <button type="button" className="ghost-button small" onClick={() => void navigator.clipboard.writeText(code)}>
                    انسخ
                  </button>
                </div>
              ) : null}

              <div className="import-box">
                <h3 className="card-title">وصلك كود من حد؟</h3>
                <textarea
                  value={paste}
                  rows={3}
                  placeholder="الصق كود الختمة هنا (بيبدأ بـ «سبيل-ختمة:»)"
                  onChange={(event) => setPaste(event.target.value)}
                />
                <button type="button" className="primary small" onClick={() => void applyCode()}>
                  سجّل اللي في الكود
                </button>
              </div>
            </>
          ) : null}
        </>
      )}

      {note ? <p className="muted small">{note}</p> : null}
    </section>
  )
}
