import { Boxes, Clock, Gauge, Tag, Users, Wallet } from 'lucide-react'
import { categoryOf, featureLabel, UNITS } from '../../lib/partners'
import { INTERESTS } from '../../lib/travel'
import { ChipGroup, Select, Textarea } from '../ui/Field'
import Input from '../ui/Input'

/** Name, price, places and what is included, for one service. The fields follow the business category. */
export default function ServiceFields({ form, set, category: value }) {
  const category = categoryOf(value)
  const input = (key) => ({ value: form[key], onChange: (e) => set(key)(e.target.value) })
  const number = (key, props) => ({ type: 'number', inputMode: 'numeric', min: 1, ...props, ...input(key) })
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Input className="sm:col-span-2" label={`Name of the ${category.noun}`} icon={Tag} maxLength={120} placeholder={category.example} {...input('name')} />
      <Input label="Price (LKR)" icon={Wallet} placeholder="e.g. 8500" {...number('price_lkr')} />
      {category.units.length > 1 ? (
        <Select label="Priced" options={UNITS.filter((u) => category.units.includes(u.value))} {...input('unit')} />
      ) : (
        <div>
          <p className="mb-1.5 text-sm font-semibold text-ink-soft">Priced</p>
          <p className="flex h-12 items-center rounded-2xl bg-white/40 px-4 text-[15px] font-semibold text-ink">{UNITS.find((u) => u.value === form.unit)?.label}</p>
        </div>
      )}
      <Input label={form.unit === 'person' && category.quantity ? 'Most people in one day' : category.capacity} icon={Users} placeholder="e.g. 2" {...number('capacity', { max: 500 })} />
      {form.unit !== 'person' && <Input label={category.quantity} icon={Boxes} {...number('quantity', { max: 500 })} />}
      {category.duration && <Input label="How long, in hours (optional)" icon={Clock} placeholder="e.g. 3" {...number('duration_hours', { min: 0.5, step: 0.5, inputMode: 'decimal' })} />}
      {value === 'vehicle' && (
        <>
          <Input label="Free km a day (optional)" icon={Gauge} placeholder="e.g. 150" {...number('km_per_day')} />
          <Input label="Price per extra km (optional)" icon={Wallet} placeholder="e.g. 75" {...number('extra_km_lkr', { min: 0 })} />
        </>
      )}
      <Textarea className="sm:col-span-2" label="Description (optional)" maxLength={1500} placeholder="What does the traveller get?" {...input('description')} />
      <ChipGroup
        className="sm:col-span-2" label="What’s included?" multiple value={form.features} onChange={set('features')}
        options={category.features.map((f) => ({ value: f, label: featureLabel(f) }))}
      />
      {category.interests && (
        <div className="sm:col-span-2">
          <ChipGroup label="Who will love it?" options={INTERESTS} value={form.interests} onChange={set('interests')} multiple />
          <p className="mt-2 text-xs text-ink-muted">YATHRA AI matches these with what each traveller wants to do.</p>
        </div>
      )}
    </div>
  )
}
