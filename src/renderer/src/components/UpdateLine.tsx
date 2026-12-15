import { useEffect, useState } from 'react'

export interface UpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'error' | 'portable' | 'dev'
  version: string | null
  percent: number | null
  portable: boolean
}

const EMPTY: UpdateState = { status: 'idle', version: null, percent: null, portable: false }

export function useUpdate(): [UpdateState, () => void] {
  const [state, setState] = useState<UpdateState>(EMPTY)

  useEffect(() => {
    let alive = true
    void window.sabil.updateState().then((next) => {
      if (alive) setState(next as UpdateState)
    })
    const off = window.sabil.onUpdate((next) => setState(next as UpdateState))
    return () => {
      alive = false
      off()
    }
  }, [])

  const install = (): void => {
    void window.sabil.installUpdate()
  }
  return [state, install]
}

export function updateText(state: UpdateState): string {
  if (state.status === 'portable') {
    return 'النسخة المحمولة مش بتحدّث نفسها. نزّل المثبت لو عايز التحديث التلقائي.'
  }
  if (state.status === 'dev') {
    return 'نسخة التطوير مش بتحدّث نفسها. التحديث بيشتغل في النسخة المثبتة.'
  }
  if (state.status === 'downloading') {
    return state.percent === null ? 'بيتنزّل تحديث في الخلفية…' : `بيتنزّل تحديث في الخلفية… ${state.percent}٪`
  }
  if (state.status === 'ready') {
    return 'تحديث جاهز — أعد التشغيل'
  }
  return 'سبيل بيتأكد من التحديثات لوحده في الخلفية، ومش بيعيد التشغيل غير لما تختار.'
}

/** A discreet line, not a dialog: nothing appears unless there is something to do. */
export default function UpdateLine(): React.JSX.Element | null {
  const [state, install] = useUpdate()
  if (state.status !== 'ready') return null
  return (
    <button type="button" className="update-line" onClick={install}>
      <span>تحديث جاهز — أعد التشغيل</span>
      {state.version ? <span className="muted small">نسخة {state.version}</span> : null}
    </button>
  )
}
