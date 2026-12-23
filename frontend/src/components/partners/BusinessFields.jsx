import { lazy, Suspense, useId, useState } from 'react'
import { CircleCheck, Clock, Globe, Mail, MapPin, MessageCircle, Phone, Store, TriangleAlert } from 'lucide-react'
import { categoryOf, checkBusinessEmail, PARTNER_LANGUAGES, placesInRange, WEEKDAYS } from '../../lib/partners'
import { ChipGroup, Textarea } from '../ui/Field'
import Input from '../ui/Input'
import { Spinner } from '../ui/States'

const LocationPicker = lazy(() => import('./LocationPicker'))

/* Shared by the join steps and the "My business" page. `set(key)` returns a setter for one field. */

function BusinessEmailField({ value, onChange }) {
  const [touched, setTouched] = useState(false)
  const messageId = useId()
  const problem = checkBusinessEmail(value)
  const showError = touched && Boolean(problem)
  const valid = touched && Boolean(value?.trim()) && !problem
  return (
    <div>
      <Input
        label="Business email (optional)" icon={Mail} type="email"
        autoComplete="email" placeholder="hello@example.com"
        value={value ?? ''} onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          setTouched(true)
          if (value !== value?.trim()) onChange(value?.trim() ?? '')
        }}
        aria-invalid={showError || undefined} aria-describedby={messageId}
      />
      <p id={messageId} aria-live="polite" className={`mt-1.5 text-xs font-medium ${showError ? 'text-rose-600' : valid ? 'text-brand-700' : 'text-ink-muted'}`}>
        {showError ? problem : valid ? '✓ Valid email format' : 'Optional contact address for your business.'}
      </p>
    </div>
  )
}

export function DetailsFields({ form, set }) {
  const category = categoryOf(form.category)
  const input = (key) => ({ value: form[key], onChange: (e) => set(key)(e.target.value) })
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Input className="sm:col-span-2" label="Business name" icon={Store} maxLength={120} placeholder="e.g. Ella Mist Homestay" {...input('name')} />
      <Textarea className="sm:col-span-2" label="Describe it to travellers" maxLength={3000} placeholder="What makes your place or service special? Travellers read this before they book." {...input('description')} />
      <Input label="Phone" icon={Phone} type="tel" autoComplete="tel" placeholder="+94 77 123 4567" {...input('phone')} />
      <Input label="WhatsApp (optional)" icon={MessageCircle} type="tel" placeholder="+94 77 123 4567" {...input('whatsapp')} />
      <BusinessEmailField value={form.email} onChange={set('email')} />
      <Input label="Website or page (optional)" icon={Globe} type="url" placeholder="https://" {...input('website')} />
      {category?.hours?.map((label, i) => (
        <Input key={label} label={label} icon={Clock} type="time" {...input(i ? 'close_time' : 'open_time')} />
      ))}
      <ChipGroup className="sm:col-span-2" label="Languages you speak" options={PARTNER_LANGUAGES} value={form.languages} onChange={set('languages')} multiple />
      {category?.closedDays && (
        <ChipGroup className="sm:col-span-2" label="Closed on" options={WEEKDAYS} value={form.closed_days} onChange={set('closed_days')} multiple />
      )}
    </div>
  )
}

export function LocationFields({ form, set, destinations }) {
  const category = categoryOf(form.category)
  const near = form.lat == null ? [] : placesInRange(destinations, form.lat, form.lon)
  const reachable = near.length > 0 || form.service_areas.length > 0
  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={<div className="grid h-72 place-items-center"><Spinner /></div>}>
        <LocationPicker
          lat={form.lat} lon={form.lon} destinations={destinations}
          onChange={(lat, lon) => { set('lat')(lat); set('lon')(lon) }}
        />
      </Suspense>
      <Input label="Address" icon={MapPin} maxLength={255} autoComplete="street-address" placeholder="e.g. 24 Passara Road, Ella" value={form.address} onChange={(e) => set('address')(e.target.value)} />
      {category?.areas && (
        <div>
          <ChipGroup label={category.areas} options={destinations.map((d) => ({ value: d.slug, label: d.name }))} value={form.service_areas} onChange={set('service_areas')} multiple />
          <p className="mt-2 text-xs text-ink-muted">Places close to your pin are included already.</p>
        </div>
      )}
      {form.lat != null && (
        <p className={`flex gap-2.5 rounded-2xl border px-4 py-3 text-sm ${reachable ? 'border-brand-200 bg-brand-50/80 text-brand-800' : 'border-amber-200 bg-amber-50/90 text-amber-800'}`}>
          {reachable ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>
            {near.length > 0
              ? <>YATHRA AI can suggest you for trips to <b>{near.map((d) => `${d.name} (${Math.round(d.km)} km)`).join(', ')}</b>{form.service_areas.length > 0 && ' and the places you picked'}.</>
              : reachable
                ? 'YATHRA AI can suggest you for trips to the places you picked.'
                : `No YATHRA destination is within 25 km of this pin yet, so the AI planner cannot suggest you${category?.areas ? '. Pick the places you serve above' : ' until we add one nearby'}.`}
          </span>
        </p>
      )}
    </div>
  )
}
