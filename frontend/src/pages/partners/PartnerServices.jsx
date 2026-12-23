import { useState } from 'react'
import { CalendarOff, Pause, Pencil, Play, Plus, Save, Trash2, Users, X } from 'lucide-react'
import { Alert } from '../../components/AuthLayout'
import PhotoUpload from '../../components/partners/PhotoUpload'
import ServiceFields from '../../components/partners/ServiceFields'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { PageHeader } from '../../components/ui/States'
import { usePartner } from '../../context/PartnerContext'
import { api, mediaUrl } from '../../lib/api'
import { categoryOf, checkService, emptyService, featureLabel, serviceForm, servicePayload, unitShort } from '../../lib/partners'
import { formatLKR, formatRange, todayISO } from '../../lib/travel'

/** Add or edit one service. */
function Editor({ service, onClose }) {
  const { business, reload } = usePartner()
  const category = categoryOf(business.category)
  const [form, setForm] = useState(() => (service ? serviceForm(service) : emptyService(business.category)))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (value) => {
    setError('')
    setForm((f) => ({ ...f, [key]: typeof value === 'function' ? value(f[key]) : value }))
  }

  async function submit(e) {
    e.preventDefault()
    const problem = checkService(form)
    if (problem) return setError(problem)
    setBusy(true)
    try {
      if (service) await api.updateService(service.id, servicePayload(form))
      else await api.createService(business.id, servicePayload(form))
      await reload()
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <GlassCard as="form" strong noValidate onSubmit={submit} className="p-5 sm:p-7">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-ink">{service ? `Edit ${service.name}` : `Add a ${category.noun}`}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full text-ink-muted transition hover:bg-white/80 hover:text-ink"><X className="h-5 w-5" /></button>
      </div>
      <ServiceFields form={form} set={set} category={business.category} />
      <div className="mt-6"><PhotoUpload label="Photos" hint="JPG, PNG or WebP, up to 8 MB each. The first one is the cover." value={form.images} onChange={set('images')} /></div>
      {error && <div className="mt-5"><Alert>{error}</Alert></div>}
      <div className="mt-6 flex gap-2">
        <Button type="submit" disabled={busy}><Save className="h-4 w-4" />{busy ? 'Saving…' : 'Save'}</Button>
        <Button type="button" variant="glass" onClick={onClose} disabled={busy}>Cancel</Button>
      </div>
    </GlassCard>
  )
}

/** Dates when the service is not available, on top of accepted bookings. */
function BlockedDates({ service }) {
  const { reload } = usePartner()
  const today = todayISO()
  const [range, setRange] = useState({ start_date: '', end_date: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      await reload()
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy(false)
    }
  }
  async function add(e) {
    e.preventDefault()
    const end = range.end_date || range.start_date
    if (end < range.start_date) return setError('The last day must be on or after the first day.')
    if (await run(() => api.blockDates(service.id, { start_date: range.start_date, end_date: end }))) setRange({ start_date: '', end_date: '' })
  }
  const date = 'h-10 w-full min-w-0 rounded-xl border border-white/80 bg-white/70 px-2.5 text-sm text-ink outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15'

  return (
    <div className="mt-4 rounded-2xl bg-white/50 p-4">
      <p className="text-sm font-bold text-ink">Days you are not available</p>
      <p className="text-xs text-ink-muted">Accepted bookings are counted already. Block days you are closed, full or booked elsewhere.</p>
      {service.blocks.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {service.blocks.map((b) => (
            <li key={b.id} className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 py-1 pl-3 pr-1 text-xs font-bold text-rose-700">
              {formatRange(b.start_date, b.end_date)}
              <button type="button" disabled={busy} aria-label={`Unblock ${formatRange(b.start_date, b.end_date)}`} onClick={() => run(() => api.unblockDates(b.id))} className="grid h-6 w-6 place-items-center rounded-full hover:bg-rose-100"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-3 grid grid-cols-2 gap-2">
        <label className="min-w-0 text-xs font-semibold text-ink-soft">First day<input type="date" required min={today} value={range.start_date} onChange={(e) => setRange((r) => ({ ...r, start_date: e.target.value }))} className={date} /></label>
        <label className="min-w-0 text-xs font-semibold text-ink-soft">Last day<input type="date" min={range.start_date || today} value={range.end_date} onChange={(e) => setRange((r) => ({ ...r, end_date: e.target.value }))} className={date} /></label>
        <Button size="sm" variant="outline" disabled={busy} className="col-span-2">Block these days</Button>
      </form>
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </div>
  )
}

function ServiceCard({ service: s, onEdit }) {
  const { business, reload } = usePartner()
  const Icon = categoryOf(business.category).icon
  const [dates, setDates] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const photo = s.images[0] ?? business.images[0]

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      await reload()
    } catch (err) {
      setError(err.message)
      setConfirm(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard as="li" strong className="overflow-hidden p-3">
      <div className="relative h-44 overflow-hidden rounded-[1.15rem]">
        {photo ? <img src={mediaUrl(photo)} alt={s.name} loading="lazy" className={`h-full w-full object-cover ${s.active ? '' : 'grayscale'}`} />
          : <div className="grid h-full place-items-center bg-gradient-to-br from-brand-400 to-teal-600"><Icon className="h-10 w-10 text-white/80" /></div>}
        <div className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/5 to-transparent" />
        {!s.active && <span className="glass-dark absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-bold">Paused</span>}
        <div className="absolute inset-x-4 bottom-3 text-white">
          <h2 className="text-lg font-bold">{s.name}</h2>
          <p className="text-sm font-semibold text-white/90">{formatLKR(s.price_lkr)} <span className="font-medium text-white/75">{unitShort(s.unit)}</span></p>
        </div>
      </div>
      <div className="@container px-2 pb-2 pt-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-soft"><Users className="h-4 w-4 text-brand-600" />{s.unit === 'person' ? `Up to ${s.capacity} people a day` : `Up to ${s.capacity} · ${s.quantity} available`}</p>
        {s.features.length > 0 && <p className="mt-1.5 text-sm text-ink-muted">{s.features.map(featureLabel).join(' · ')}</p>}
        {error && <div className="mt-3"><Alert>{error}</Alert></div>}
        {confirm ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm font-semibold text-ink">Delete this for good?</p>
            <Button size="sm" variant="glass" onClick={() => setConfirm(false)} disabled={busy}>Keep it</Button>
            <Button size="sm" onClick={() => run(() => api.deleteService(s.id))} disabled={busy} className="!from-rose-600 !to-rose-500 !shadow-none">Delete</Button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2 @min-[22rem]:grid-cols-4">
            <Button size="sm" className="!px-1" onClick={onEdit}><Pencil className="h-4 w-4" />Edit</Button>
            <Button size="sm" variant="outline" className="!px-1" aria-expanded={dates} onClick={() => setDates((d) => !d)}><CalendarOff className="h-4 w-4" />Dates</Button>
            <Button size="sm" variant="outline" className="!px-1" disabled={busy} onClick={() => run(() => api.updateService(s.id, { ...servicePayload(serviceForm(s)), active: !s.active }))}>
              {s.active ? <><Pause className="h-4 w-4" />Pause</> : <><Play className="h-4 w-4" />Resume</>}
            </Button>
            <Button size="sm" variant="outline" aria-label={`Delete ${s.name}`} onClick={() => setConfirm(true)} className="!px-1 hover:!border-rose-400 hover:!text-rose-600"><Trash2 className="h-4 w-4" />Delete</Button>
          </div>
        )}
        {dates && <BlockedDates service={s} />}
      </div>
    </GlassCard>
  )
}

export default function PartnerServices() {
  const { business } = usePartner()
  const category = categoryOf(business.category)
  const [editing, setEditing] = useState(null) // null | 'new' | service id
  const service = business.services.find((s) => s.id === editing)

  return (
    <>
      <PageHeader
        eyebrow={business.name} title={`Your ${category.services.toLowerCase()}`}
        subtitle="Prices, photos and dates you set here go straight into YATHRA AI trip plans."
        actions={!editing && <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" />Add a {category.noun}</Button>}
      />
      {editing === 'new' || service ? (
        <Editor key={editing} service={service} onClose={() => { setEditing(null); window.scrollTo(0, 0) }} />
      ) : business.services.length ? (
        <ul className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {business.services.map((s) => <ServiceCard key={s.id} service={s} onEdit={() => { setEditing(s.id); window.scrollTo(0, 0) }} />)}
        </ul>
      ) : (
        <GlassCard strong className="p-10 text-center text-sm text-ink-soft">Nothing on sale yet. Add a {category.noun} so travellers can find you.</GlassCard>
      )}
    </>
  )
}
