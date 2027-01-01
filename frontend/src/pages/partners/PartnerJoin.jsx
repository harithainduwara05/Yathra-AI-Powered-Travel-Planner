import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Lock, Mail, MapPin, Phone, Store, User } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, SocialAuth } from '../../components/AuthLayout'
import EmailCode, { useEmailCode } from '../../components/EmailCode'
import Logo from '../../components/Logo'
import { DetailsFields, LocationFields } from '../../components/partners/BusinessFields'
import PhotoUpload from '../../components/partners/PhotoUpload'
import ServiceFields from '../../components/partners/ServiceFields'
import Photo from '../../components/ui/Photo'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { LegalLink, PasswordRules } from '../../components/ui/AuthBits'
import Input, { Checkbox } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/States'
import { useAuth } from '../../context/AuthContext'
import { api, mediaUrl } from '../../lib/api'
import { nameProblem } from '../../lib/name'
import { passwordProblem } from '../../lib/password'
import {
  CATEGORIES, categoryOf, checkDetails, checkLocation, checkService, emptyBusiness, emptyService, featureLabel, servicePayload, unitShort,
} from '../../lib/partners'
import { formatLKR } from '../../lib/travel'

const STEPS = ['Service', 'Details', 'Location', 'Price', 'Photos', 'Review']
const LOGIN = { pathname: '/partners/login', state: { from: { pathname: '/partners/join' } } }

// The answers survive a refresh in this tab. Keyed by user, so another account never sees them.
const draftKey = (user) => `partner_draft_${user.id}`
function readDraft(user) {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(user)))
  } catch {
    return null
  }
}

function Frame({ children, wide = false }) {
  return (
    <div className="partner-ui relative isolate grid min-h-[100svh] place-items-center p-4 sm:p-8 animate-page">
      <Photo src="/images/partner-hero.jpg" sizes="50vw" aria-hidden className="fixed inset-0 -z-20 h-full w-full object-cover" />
      <div className="fixed inset-0 -z-10 bg-[#eef6f5]/55 backdrop-blur-sm" />
      <GlassCard strong className={`w-full p-6 sm:p-10 ${wide ? 'max-w-4xl' : 'max-w-xl'}`}>{children}</GlassCard>
    </div>
  )
}

/** First step for people without a partner account. */
function Account() {
  const { user, isTraveller, register } = useAuth()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', terms: false })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const emailCode = useEmailCode()
  const onChange = (e) => {
    const { name, value, type, checked } = e.target
    setError('')
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }))
  }
  // Signed in after this: the steps take over
  const createAccount = (code) => register(form.full_name, form.email, form.password, 'partner', code)
  async function submit(e) {
    e.preventDefault()
    if (nameProblem(form.full_name)) return setError(nameProblem(form.full_name))
    if (passwordProblem(form.password)) return setError(passwordProblem(form.password))
    if (!form.terms) return setError('Please accept the terms to continue.')
    setBusy(true)
    try {
      if (!(await emailCode.start(form.email))) await createAccount()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  if (emailCode.open) {
    return (
      <Frame>
        <Logo to="/partners" tagline="Partners" />
        <h1 className="mt-8 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Check your email</h1>
        <p className="mb-7 mt-2 text-ink-soft">Confirm that this address is yours. Next you tell us about your business.</p>
        <EmailCode flow={emailCode} onVerify={createAccount} />
      </Frame>
    )
  }
  return (
    <Frame>
      <Logo to="/partners" tagline="Partners" />
      <h1 className="mt-8 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Join YATHRA Partners</h1>
      <p className="mt-2 text-ink-soft">First, your partner account. Next you tell us about your business.</p>
      {user && isTraveller && (
        <div className="mt-5">
          <Alert tone="info">Partner accounts are separate from traveller accounts. Create a partner account below, or log in to an existing partner account.</Alert>
        </div>
      )}
      <form onSubmit={submit} className="mt-7 flex flex-col gap-4">
        <Input label="Your name" icon={User} name="full_name" autoComplete="name" required maxLength={120} value={form.full_name} onChange={onChange} />
        <Input label="Email address" icon={Mail} type="email" name="email" autoComplete="email" placeholder="you@example.com" required value={form.email} onChange={onChange} />
        <Input label="Password" icon={Lock} type="password" name="password" autoComplete="new-password" placeholder="Min. 8 characters" required maxLength={72} value={form.password} onChange={onChange} />
        <PasswordRules value={form.password} />
        <Checkbox name="terms" checked={form.terms} onChange={onChange}>I agree to the <LegalLink to="/terms">Terms of Service</LegalLink> and <LegalLink to="/privacy">Privacy Policy</LegalLink>.</Checkbox>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : <>Continue<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}</Button>
      </form>
      <SocialAuth label="Continue with Google" role="partner" />
      <p className="mt-5 text-center text-sm text-ink-soft">
        Already have a partner account? <Link to={LOGIN.pathname} state={LOGIN.state} className="font-bold text-brand-700 hover:underline">Log in</Link>
      </p>
    </Frame>
  )
}

function CategoryStep({ value, onChange }) {
  return (
    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3 lg:grid-cols-4">
      {CATEGORIES.map((c) => {
        const on = c.value === value
        return (
          <button
            key={c.value} type="button" aria-pressed={on} onClick={() => onChange(c.value)}
            className={`group relative isolate flex min-h-44 flex-col justify-end overflow-hidden rounded-3xl p-2.5 sm:p-4 text-left text-white transition hover:-translate-y-0.5 ${on ? 'ring-4 ring-brand-500' : ''}`}
          >
            <Photo src={c.image} sizes="(min-width: 1024px) 220px, 50vw" className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
            <span className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/90 via-ink/65 to-ink/10" />
            <span className={`absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full ${on ? 'bg-brand-600' : 'glass-dark'}`}>{on ? <Check className="h-4 w-4" /> : <c.icon className="h-4 w-4" />}</span>
            <span className="text-[13px] font-bold sm:text-base !leading-tight">{c.label}</span>
            <span className="mt-1 text-xs leading-snug text-white/85">{c.hint}</span>
          </button>
        )
      })}
    </div>
  )
}

function Review({ business, service }) {
  const category = categoryOf(business.category)
  const photo = service.images[0] ?? business.images[0]
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1.1fr]">
      <div className="relative min-h-56 overflow-hidden rounded-3xl">
        {photo ? <img src={mediaUrl(photo)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          : <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-brand-400 to-teal-600"><category.icon className="h-12 w-12 text-white/80" /></div>}
        <span className="glass-dark absolute left-4 top-4 rounded-full px-3 py-1 text-xs font-bold">{category.label}</span>
      </div>
      <div>
        <h2 className="text-xl font-extrabold text-ink">{business.name}</h2>
        <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-soft"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />{business.address}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft"><Phone className="h-4 w-4 text-brand-600" />{business.phone}</p>
        {business.description && <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm text-ink-soft">{business.description}</p>}
        <div className="mt-4 rounded-2xl bg-white/60 p-4">
          <p className="font-bold text-ink">{service.name}</p>
          <p className="mt-0.5 text-lg font-extrabold text-brand-700">{formatLKR(Number(service.price_lkr))} <span className="text-sm font-semibold text-ink-muted">{unitShort(service.unit)}</span></p>
          <p className="mt-1 text-sm text-ink-soft">{[`Up to ${service.capacity} people`, ...service.features.map(featureLabel)].join(' · ')}</p>
        </div>
        {!photo && <p className="mt-3 text-sm font-semibold text-amber-700">No photos yet. Listings with photos rank higher, and you can add them any time.</p>}
      </div>
    </div>
  )
}

function GuideDocuments({ documents, onChange, onError }) {
  async function selectDocument(event, kind) {
    const file = event.target.files?.[0]
    onChange((current) => ({ ...current, [kind]: null }))
    if (!file) return
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size > 2 * 1024 * 1024) {
      event.target.value = ''
      onError('Choose a PDF, JPEG or PNG document up to 2 MB.')
      return
    }
    try {
      const content = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      onChange((current) => ({ ...current, [kind]: { filename: file.name, content } }))
      onError('')
    } catch {
      onError('Could not read the document. Please select it again.')
    }
  }
  return (
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      {[
        ['guide_credential', 'Applicable guide credential (required)'],
        ['guide_business_registration', 'Business registration (optional)'],
      ].map(([kind, label]) => (
        <label key={kind} className="text-sm font-semibold text-ink-soft">
          {label}
          <input type="file" accept="application/pdf,image/jpeg,image/png" className="mt-2 block w-full text-sm"
            onChange={(event) => selectDocument(event, kind)} />
          <span className="mt-1 block text-xs font-normal">PDF, JPEG or PNG, up to 2 MB.{documents[kind] && ` Selected: ${documents[kind].filename}`}</span>
        </label>
      ))}
    </div>
  )
}

function Steps() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [saved] = useState(() => readDraft(user))
  const [step, setStep] = useState(saved?.step ?? 0)
  const [business, setBusiness] = useState(saved?.business ?? emptyBusiness)
  const [guideDocuments, setGuideDocuments] = useState({})
  const [service, setService] = useState(saved?.service ?? emptyService())
  const [destinations, setDestinations] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api.destinations().then(setDestinations).catch((err) => setError(err.message)) }, [])
  useEffect(() => { sessionStorage.setItem(draftKey(user), JSON.stringify({ step, business, service })) }, [user, step, business, service])

  const setter = (update) => (key) => (value) => {
    setError('')
    update((f) => ({ ...f, [key]: typeof value === 'function' ? value(f[key]) : value }))
  }
  const setB = setter(setBusiness)
  const setS = setter(setService)

  function chooseCategory(category) {
    setError('')
    if (category === business.category) return
    setGuideDocuments({})
    // Units, features and hours belong to the old category
    setBusiness((b) => ({ ...b, category, service_areas: [], open_time: '', close_time: '', closed_days: [] }))
    setService((s) => ({ ...emptyService(category), images: s.images }))
  }

  const checks = [
    () => (business.category ? '' : 'Choose what you offer.'),
    () => checkDetails(business) || (business.category === 'guide' && !guideDocuments.guide_credential ? 'Please select your applicable guide credential.' : ''),
    () => checkLocation(business),
    () => checkService(service),
  ]
  function goTo(target) {
    // Moving forward checks every step in between
    for (let s = 0; s < target; s++) {
      const problem = checks[s]?.()
      if (problem) { setStep(s); setError(problem); return false }
    }
    setError('')
    setStep(target)
    window.scrollTo(0, 0)
    return true
  }

  async function publish() {
    if (!goTo(STEPS.length - 1)) return
    setBusy(true)
    try {
      const created = await api.createBusiness({ ...business, service: servicePayload(service),
        ...(business.category === 'guide' ? guideDocuments : {}) })
      sessionStorage.setItem('partner_business', created.id)
      navigate('/partners/dashboard', { replace: true })
      sessionStorage.removeItem(draftKey(user))
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const noun = categoryOf(business.category)?.noun ?? 'service'
  const pages = [
    ['What do you offer travellers?', 'Choose one to start. You can add more businesses to the same account later.', <CategoryStep key="c" value={business.category} onChange={chooseCategory} />],
    ['Tell us about your business', 'Travellers see this, and use the phone number to reach you.', <div key="d">
      <DetailsFields form={business} set={setB} />
      {business.category === 'guide' && <GuideDocuments documents={guideDocuments} onChange={setGuideDocuments} onError={setError} />}
    </div>],
    ['Where are you?', 'YATHRA AI suggests you when someone plans a trip near this place.', <LocationFields key="l" form={business} set={setB} destinations={destinations} />],
    [`Add your first ${noun}`, 'Use your real price: YATHRA AI fits it into each traveller’s budget.', business.category && <ServiceFields key="s" form={service} set={setS} category={business.category} />],
    ['Show it off', 'Clear daylight photos work best. You can skip this and add them later.', (
      <div key="p" className="flex flex-col gap-7">
        <PhotoUpload label="Your business" hint="JPG, PNG or WebP, up to 8 MB each. The first one is the cover." value={business.images} onChange={setB('images')} />
        <PhotoUpload label={service.name || `The ${noun}`} value={service.images} onChange={setS('images')} />
      </div>
    )],
    ['Check and publish', 'This is how your listing starts. Everything can be changed later.', step === 5 && <Review key="r" business={business} service={service} />],
  ]
  const [title, subtitle, body] = pages[step]
  const last = step === STEPS.length - 1

  return (
    <Frame wide>
      <div className="flex items-center justify-between gap-4">
        <Logo to="/partners" tagline="Partners" />
        <p className="hidden text-sm font-semibold text-ink-muted sm:block">{user.full_name}</p>
      </div>
      <ol className="mt-8 grid grid-cols-6 gap-1.5 sm:gap-2">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button type="button" onClick={() => goTo(i)} disabled={busy} aria-label={`Step ${i + 1}: ${label}`} aria-current={i === step ? 'step' : undefined} className="w-full text-left">
              <span className={`block h-1.5 rounded-full transition ${i <= step ? 'bg-brand-500' : 'bg-ink/10'}`} />
              <span className={`mt-2 hidden text-xs font-bold sm:block ${i === step ? 'text-brand-700' : 'text-ink-muted'}`}>{i + 1}. {label}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="eyebrow mt-6"><Store className="h-3.5 w-3.5" />Step {step + 1} of {STEPS.length}</p>
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
      <p className="mt-2 text-ink-soft">{subtitle}</p>
      <div className="mt-7">{body}</div>
      {error && <div className="mt-6"><Alert>{error}</Alert></div>}
      <div className="mt-9 flex flex-wrap items-center justify-between gap-2 max-sm:[&>*]:px-3">
        {step > 0 ? <Button variant="glass" onClick={() => goTo(step - 1)} disabled={busy}><ArrowLeft className="h-4 w-4" />Back</Button>
          : <Button variant="glass" to="/partners">Cancel</Button>}
        <Button onClick={last ? publish : () => goTo(step + 1)} disabled={busy}>
          {busy ? 'Publishing…' : last ? 'Publish my business' : 'Continue'}
          {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
        </Button>
      </div>
    </Frame>
  )
}

export default function PartnerJoin() {
  const { user, isPartner, loading } = useAuth()
  if (loading) return <Spinner full />
  return isPartner ? <Steps key={user.id} /> : <Account />
}
