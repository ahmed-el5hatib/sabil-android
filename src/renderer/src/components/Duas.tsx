import { useState } from 'react'
import type { DuaCategory } from '../../../shared/types'

export default function Duas({ categories }: { categories: DuaCategory[] }): React.JSX.Element {
  const [active, setActive] = useState(categories[0]?.id ?? '')
  const current = categories.find((entry) => entry.id === active) ?? categories[0]

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">دعاء بالموقف</h1>
          <p className="muted">اختار اللي انت فيه، والدعاء يطلع لك.</p>
        </div>
      </header>

      <div className="chips">
        {categories.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`chip${current?.id === entry.id ? ' active' : ''}`}
            onClick={() => setActive(entry.id)}
          >
            {entry.title}
          </button>
        ))}
      </div>

      <ul className="dua-list">
        {(current?.items ?? []).map((item, index) => (
          <li key={`${current?.id}-${index}`} className="card">
            <p className="card-body">{item.text}</p>
            <div className="card-foot">
              <span className="ref">{item.ref}</span>
              {item.repeat && item.repeat > 1 ? <span className="badge">× {item.repeat}</span> : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
