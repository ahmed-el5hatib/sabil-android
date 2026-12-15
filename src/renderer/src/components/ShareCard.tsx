import { useEffect, useRef, useState } from 'react'
import { todayLabel } from '../lib/format'

/** A square card with الحمد لله, drawn on a canvas at 1080 px and saved as a PNG. */
export default function ShareCard({ onClose }: { onClose: () => void }): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const draw = (): void => {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return
      const size = 1080
      canvas.width = size
      canvas.height = size

      ctx.fillStyle = '#14213D'
      ctx.fillRect(0, 0, size, size)
      ctx.strokeStyle = 'rgba(201, 162, 39, 0.45)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(size / 2, size / 2, size * 0.43, 0, Math.PI * 2)
      ctx.stroke()

      ctx.fillStyle = '#C9A227'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.direction = 'rtl'
      const word = 'الحمد لله'
      let fontSize = 300
      ctx.font = `${fontSize}px "Aref Ruqaa"`
      while (ctx.measureText(word).width > size * 0.66 && fontSize > 40) {
        fontSize -= 6
        ctx.font = `${fontSize}px "Aref Ruqaa"`
      }
      ctx.fillText(word, size / 2, size / 2 - 10)

      ctx.font = '34px Cairo'
      ctx.fillStyle = 'rgba(244, 237, 225, 0.72)'
      ctx.fillText(todayLabel(), size / 2, size * 0.76)
      ctx.font = '30px Cairo'
      ctx.fillStyle = 'rgba(201, 162, 39, 0.85)'
      ctx.fillText('سبيل', size / 2, size * 0.84)
    }

    if (document.fonts?.ready) void document.fonts.ready.then(draw)
    else draw()
  }, [])

  const save = async (): Promise<void> => {
    const canvas = canvasRef.current
    if (!canvas) return
    const stamp = new Date().toISOString().slice(0, 10)
    const result = await window.sabil.saveImage(canvas.toDataURL('image/png'), `sabil-${stamp}.png`)
    if (result.ok && result.path) setSaved(result.path)
    else if (result.reason !== 'canceled') setError('مقدرتش أحفظ الصورة.')
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal share" onClick={(event) => event.stopPropagation()}>
        <h2 className="display modal-title">كارت الحمد لله</h2>
        <canvas ref={canvasRef} className="share-canvas" />
        {saved ? <p className="muted small">اتحفظت في: {saved}</p> : null}
        {error ? <p className="notice error">{error}</p> : null}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            إغلاق
          </button>
          <button type="button" className="primary" onClick={() => void save()}>
            احفظ الصورة
          </button>
        </div>
      </div>
    </div>
  )
}
