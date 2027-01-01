import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../lib/api'
import { shrinkPhoto } from '../../lib/shrinkPhoto'
import { Alert } from '../AuthLayout'
import Avatar from '../ui/Avatar'

/** The user's picture with a camera button to change it. */
export default function ProfilePhoto() {
  const { user, setUser } = useAuth()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      setUser(await action())
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function pick(e) {
    const file = e.target.files[0]
    e.target.value = '' // choosing the same file again must work
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Please choose a photo.')
    run(async () => api.uploadProfilePhoto(await shrinkPhoto(file)))
  }

  return (
    <div aria-busy={busy}>
      <button
        type="button" onClick={() => input.current.click()} disabled={busy}
        aria-label={user.photo ? 'Change your photo' : 'Add a photo'}
        className="group relative mx-auto block rounded-full outline-none focus-visible:ring-4 focus-visible:ring-brand-500/40"
      >
        <Avatar name={user.full_name} photo={user.photo} className={`h-24 w-24 text-3xl ring-4 ring-white transition ${busy ? 'opacity-50' : ''}`} />
        <span className="absolute bottom-0 right-0 grid h-9 w-9 place-items-center rounded-full bg-ink text-white ring-4 ring-white transition group-hover:bg-brand-600">
          <Camera className="h-4 w-4" />
        </span>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
      <div className="mt-2 flex justify-center gap-4 text-sm font-bold">
        <button type="button" onClick={() => input.current.click()} disabled={busy} className="text-brand-700 hover:underline">
          {busy ? 'Please wait…' : user.photo ? 'Change photo' : 'Add a photo'}
        </button>
        {user.photo && !busy && <button type="button" onClick={() => run(api.removeProfilePhoto)} className="text-ink-muted hover:text-rose-600">Remove</button>}
      </div>
      {error && <div className="mt-3 text-left"><Alert>{error}</Alert></div>}
    </div>
  )
}
