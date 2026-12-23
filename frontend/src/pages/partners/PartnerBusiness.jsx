import { useState } from 'react'
import { CheckCircle2, Images, MapPin, Save, Store } from 'lucide-react'
import { Alert } from '../../components/AuthLayout'
import { DetailsFields, LocationFields } from '../../components/partners/BusinessFields'
import PhotoUpload from '../../components/partners/PhotoUpload'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { Checkbox } from '../../components/ui/Input'
import { PageHeader } from '../../components/ui/States'
import { usePartner } from '../../context/PartnerContext'
import { api } from '../../lib/api'
import { businessForm, categoryOf, checkDetails, checkLocation } from '../../lib/partners'

function Section({ icon: Icon, title, children }) {
  return (
    <GlassCard strong className="p-5 sm:p-7">
      <h2 className="mb-5 flex items-center gap-2 text-sm font-bold text-ink"><Icon className="h-4 w-4 text-brand-600" />{title}</h2>
      {children}
    </GlassCard>
  )
}

export default function PartnerBusiness() {
  const { business, destinations, reload } = usePartner()
  const [form, setForm] = useState(() => businessForm(business))
  const [state, setState] = useState({ busy: false, error: '', saved: false })
  const set = (key) => (value) => {
    setState((s) => ({ ...s, error: '', saved: false }))
    setForm((f) => ({ ...f, [key]: typeof value === 'function' ? value(f[key]) : value }))
  }

  async function submit(e) {
    e.preventDefault()
    const problem = checkDetails(form) || checkLocation(form)
    if (problem) return setState({ busy: false, error: problem, saved: false })
    setState({ busy: true, error: '', saved: false })
    try {
      await api.updateBusiness(business.id, form)
      await reload()
      setState({ busy: false, error: '', saved: true })
    } catch (err) {
      setState({ busy: false, error: err.message, saved: false })
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader eyebrow={categoryOf(business.category).label} title="Your business" subtitle="What travellers see, and how they reach you." />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Section icon={Store} title="Details">
          <DetailsFields form={form} set={set} />
          <Checkbox className="mt-6" checked={form.active} onChange={(e) => set('active')(e.target.checked)}>
            <b className="text-ink">Open for travellers.</b> Turn this off to hide the business for a while, for example off season.
          </Checkbox>
        </Section>
        <div className="flex flex-col gap-5">
          <Section icon={MapPin} title="Location"><LocationFields form={form} set={set} destinations={destinations} /></Section>
          <Section icon={Images} title="Photos"><PhotoUpload hint="JPG, PNG or WebP, up to 8 MB each. The first one is the cover." value={form.images} onChange={set('images')} /></Section>
        </div>
      </div>
      <GlassCard strong className="sticky bottom-3 z-30 mt-5 flex flex-wrap items-center gap-4 p-4">
        <Button type="submit" disabled={state.busy}><Save className="h-4 w-4" />{state.busy ? 'Saving…' : 'Save changes'}</Button>
        {state.saved && <span className="flex items-center gap-1.5 text-sm font-semibold text-brand-700"><CheckCircle2 className="h-4 w-4" />Saved</span>}
        {state.error && <Alert>{state.error}</Alert>}
      </GlassCard>
    </form>
  )
}
