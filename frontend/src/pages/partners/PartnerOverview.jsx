import { ArrowRight, CalendarCheck, Circle, CircleCheck, Clock, Eye, Mail, PauseCircle, Route, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import BookingCard from '../../components/partners/BookingCard'
import BusinessGrowthChart from '../../components/partners/BusinessGrowthChart'
import GuestReviews from '../../components/partners/GuestReviews'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { ErrorState, PageHeader, Spinner } from '../../components/ui/States'
import { useAuth } from '../../context/AuthContext'
import { usePartner } from '../../context/PartnerContext'
import { mediaUrl } from '../../lib/api'
import { categoryOf, placesInRange, unitShort } from '../../lib/partners'
import { formatDate, formatLKR, todayISO } from '../../lib/travel'

function Stat({ icon: Icon, label, value }) {
  return (
    <GlassCard strong className="flex min-w-0 flex-col items-start gap-2 p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-5">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Icon className="h-5 w-5" /></span>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="text-base font-extrabold leading-tight text-ink sm:text-xl">{value}</p>
        <p className="mt-1 text-xs font-semibold text-ink-soft sm:text-sm">{label}</p>
      </div>
    </GlassCard>
  )
}

/** What the planner looks at, as a checklist (see planner/partners.py). */
function Readiness({ business }) {
  const { destinations } = usePartner()
  const category = categoryOf(business.category)
  const live = business.services.filter((s) => s.active)
  const services = '/partners/dashboard/services'
  const profile = '/partners/dashboard/business'
  const checks = [
    [placesInRange(destinations, business.lat, business.lon).length > 0 || business.service_areas.length > 0, 'Serves a YATHRA destination', profile],
    [live.length > 0, `At least one ${category.noun} on sale`, services],
    [business.images.length > 0 || live.some((s) => s.images.length), 'Has photos', profile],
    [Boolean(business.description), 'Has a description', profile],
    [live.length > 0 && live.every((s) => s.features.length), 'Says what is included', services],
    ...(category.interests ? [[live.length > 0 && live.every((s) => s.interests.length), 'Matched to traveller interests', services]] : []),
  ]
  const done = checks.filter(([ok]) => ok).length
  return (
    <GlassCard strong className="p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-ink">Ready for YATHRA AI</h2>
        <span className="text-sm font-extrabold text-brand-700">{done}/{checks.length}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/10"><div className="h-full rounded-full bg-brand-500" style={{ width: `${(done / checks.length) * 100}%` }} /></div>
      <ul className="mt-4 flex flex-col gap-2.5 text-sm">
        {checks.map(([ok, label, to]) => (
          <li key={label} className="flex items-center gap-2.5">
            {ok ? <CircleCheck className="h-4 w-4 shrink-0 text-brand-600" /> : <Circle className="h-4 w-4 shrink-0 text-ink-muted" />}
            <span className={ok ? 'text-ink-soft' : 'font-semibold text-ink'}>{label}</span>
            {!ok && <Link to={to} className="ml-auto text-xs font-bold text-brand-700 hover:underline">Fix</Link>}
          </li>
        ))}
      </ul>
    </GlassCard>
  )
}

function Notice({ icon: Icon, children }) {
  return (
    <p className="mb-5 flex gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-800">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" /><span>{children}</span>
    </p>
  )
}

export default function PartnerOverview() {
  const { user } = useAuth()
  const { business, bookings, bookingsError } = usePartner()
  if (bookingsError) return <ErrorState message={bookingsError} />
  if (!bookings) return <Spinner full />

  const today = todayISO()
  const category = categoryOf(business.category)
  const pending = bookings.filter((b) => b.status === 'pending')
  const ahead = bookings.filter((b) => b.status === 'accepted' && b.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date))

  return (
    <>
      <PageHeader
        eyebrow={`${category.label} · ${business.nearest.in_range ? business.nearest.name : business.address}`}
        title={`Ayubowan, ${user.full_name.split(' ')[0]}`}
        subtitle={pending.length ? `${pending.length} booking request${pending.length > 1 ? 's are' : ' is'} waiting for your answer.` : bookings.length ? 'You have answered every booking request.' : 'Your first booking request will show up here.'}
      />
      {business.status !== 'approved' && (
        <Notice icon={Clock}>
          {business.status === 'pending' ? 'We are reviewing your business. Travellers and YATHRA AI see it once it is approved.' : 'This business was not approved, so travellers cannot see it.'}
        </Notice>
      )}
      {!business.active && <Notice icon={PauseCircle}>This business is paused, so travellers and YATHRA AI cannot see it. <Link to="/partners/dashboard/business" className="font-bold underline">Turn it on again</Link></Notice>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Clock} label="Waiting for you" value={pending.length} />
        <Stat icon={CalendarCheck} label="Upcoming bookings" value={ahead.length} />
        <Stat icon={Wallet} label="Upcoming value" value={formatLKR(ahead.reduce((n, b) => n + b.total_lkr, 0))} />
        <Stat icon={Route} label="AI recommendations" value={business.services.reduce((n, s) => n + s.recommended, 0)} />
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-2">
          <BusinessGrowthChart bookings={bookings} />
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-ink">Waiting for you</h2>
              <Link to="/partners/dashboard/bookings" className="flex items-center gap-1 text-sm font-bold text-brand-700 hover:underline">All bookings<ArrowRight className="h-4 w-4" /></Link>
            </div>
            {pending.length ? (
              <ul className="flex flex-col gap-4">{pending.slice(0, 3).map((b) => <BookingCard key={b.id} booking={b} />)}</ul>
            ) : (
              <GlassCard strong className="p-6 text-sm text-ink-soft">No requests right now. They appear here as soon as a traveller asks for one of your {category.services.toLowerCase()}.</GlassCard>
            )}
          </section>
          {ahead.length > 0 && (
            <GlassCard strong className="p-5">
              <h2 className="text-sm font-bold text-ink">Coming up</h2>
              <ul className="mt-3 flex flex-col divide-y divide-ink/5">
                {ahead.slice(0, 5).map((b) => (
                  <li key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="w-16 shrink-0 font-bold text-brand-700">{formatDate(b.start_date)}</span>
                    <span className="min-w-0 flex-1 truncate text-ink"><b>{b.traveller_name}</b> · {b.service_name}</span>
                    <span className="font-semibold text-ink-soft">{formatLKR(b.total_lkr)}</span>
                  </li>
                ))}
              </ul>
            </GlassCard>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <GuestReviews key={business.id} business={business} />
          <GlassCard strong className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Mail className="h-4 w-4 text-brand-600" />Business email</h2>
            {business.email ? (
              <>
                <p className="mt-3 break-all text-sm text-ink">{business.email}</p>
                <p className="mt-1 text-xs text-ink-soft">Contact address saved. Email ownership is unconfirmed.</p>
              </>
            ) : (
              <p className="mt-3 text-sm text-ink-soft">No business email added yet.</p>
            )}
            <Link to="/partners/dashboard/business" className="mt-3 inline-block text-sm font-bold text-brand-700 hover:underline">
              {business.email ? 'Edit business email' : 'Add business email'}
            </Link>
          </GlassCard>
          <Readiness business={business} />
          <GlassCard strong className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Eye className="h-4 w-4 text-brand-600" />What YATHRA AI reads</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {business.services.map((s) => {
                const photo = s.images[0] ?? business.images[0]
                return (
                  <li key={s.id} className={`flex items-center gap-3 ${s.active ? '' : 'opacity-50'}`}>
                    {photo ? <img src={mediaUrl(photo)} alt="" className="h-12 w-14 shrink-0 rounded-xl object-cover" /> : <span className="grid h-12 w-14 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><category.icon className="h-5 w-5" /></span>}
                    <div className="min-w-0 text-sm">
                      <p className="truncate font-bold text-ink">{s.name}{!s.active && ' (paused)'}</p>
                      <p className="text-xs text-ink-soft">{formatLKR(s.price_lkr)} {unitShort(s.unit)} · up to {s.capacity} · in {s.recommended} plan{s.recommended === 1 ? '' : 's'}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
            <Button to="/partners/dashboard/services" variant="outline" size="sm" className="mt-4 w-full">Manage {category.services.toLowerCase()}</Button>
          </GlassCard>
        </div>
      </div>
    </>
  )
}
