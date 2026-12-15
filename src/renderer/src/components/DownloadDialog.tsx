import { useState } from 'react'
import type { Quality, Settings } from '../../../shared/types'

export interface DownloadChoice {
  quality: Quality
  audioOnly: boolean
}

interface Props {
  title: string
  scope: 'single' | 'playlist'
  settings: Settings
  onCancel: () => void
  onStart: (choice: DownloadChoice) => Promise<void>
}

const QUALITIES: Array<{ id: Quality; label: string }> = [
  { id: 'best', label: 'أفضل جودة' },
  { id: '1080', label: 'حتى 1080p' },
  { id: '720', label: 'حتى 720p' },
  { id: '480', label: 'حتى 480p' }
]

export default function DownloadDialog({ title, scope, settings, onCancel, onStart }: Props): React.JSX.Element {
  const [quality, setQuality] = useState<Quality>(settings.quality)
  const [audioOnly, setAudioOnly] = useState(settings.audioOnly)
  const [busy, setBusy] = useState(false)

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2 className="display modal-title">تنزيل</h2>
        <p className="muted small clamp">{title}</p>

        <fieldset className="field">
          <legend>المدى</legend>
          <p className="value">{scope === 'playlist' ? 'القناة أو القايمة كلها' : 'الحلقة دي لوحدها'}</p>
        </fieldset>

        <fieldset className="field">
          <legend>الجودة</legend>
          <div className="chips">
            {QUALITIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip${quality === item.id ? ' active' : ''}`}
                onClick={() => setQuality(item.id)}
                disabled={audioOnly}
              >
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>الشكل</legend>
          <div className="chips">
            <button type="button" className={`chip${audioOnly ? '' : ' active'}`} onClick={() => setAudioOnly(false)}>
              فيديو
            </button>
            <button type="button" className={`chip${audioOnly ? ' active' : ''}`} onClick={() => setAudioOnly(true)}>
              صوت بس
            </button>
          </div>
        </fieldset>

        <p className="muted small">
          التنزيل للاستخدام الشخصي. المحتوى ملك أصحابه، والتطبيق مش بيعيد نشر حاجة.
        </p>

        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onCancel}>
            إلغاء
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onStart({ quality, audioOnly })
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'بيبدأ…' : 'ابدأ التنزيل'}
          </button>
        </div>
      </div>
    </div>
  )
}
