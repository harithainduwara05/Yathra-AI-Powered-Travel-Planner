import { useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { api, mediaUrl } from '../../lib/api'
import { Alert } from '../AuthLayout'

const MAX = 8 // same as MAX_IMAGES in backend/app/partner_schemas.py

/** Photo grid with upload. `value` is a list of URLs; `onChange` gets an updater like a state setter. */
export default function PhotoUpload({ label, hint, value, onChange }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(0)
  const [error, setError] = useState('')

  async function add(files) {
    const list = [...files].slice(0, MAX - value.length)
    setError(files.length > list.length ? `You can add up to ${MAX} photos.` : '')
    setBusy(list.length)
    for (const file of list) {
      try {
        const { url } = await api.uploadPartnerImage(file)
        onChange((v) => [...v, url])
      } catch (err) {
        setError(`${file.name}: ${err.message}`)
      }
      setBusy((n) => n - 1)
    }
  }

  return (
    <div>
      {label && <p className="mb-1 text-sm font-semibold text-ink-soft">{label}</p>}
      {hint && <p className="mb-3 text-xs text-ink-muted">{hint}</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {value.map((url, i) => (
          <li key={url} className="group relative aspect-[4/3] overflow-hidden rounded-2xl bg-white/60">
            <img src={mediaUrl(url)} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
            {i === 0 && <span className="glass-dark absolute bottom-2 left-2 rounded-full px-2.5 py-0.5 text-[11px] font-bold">Cover</span>}
            <button
              type="button"
              aria-label={`Remove photo ${i + 1}`}
              onClick={() => onChange((v) => v.filter((x) => x !== url))}
              className="glass-dark absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full transition hover:bg-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
        {value.length < MAX && (
          <li>
            <button
              type="button"
              disabled={busy > 0}
              onClick={() => input.current.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (!busy) add(e.dataTransfer.files) }}
              className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/50 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-60"
            >
              <ImagePlus className="h-6 w-6" />
              {busy ? `Uploading ${busy}…` : 'Add photos'}
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
        onChange={(e) => { add(e.target.files); e.target.value = '' }}
      />
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </div>
  )
}
