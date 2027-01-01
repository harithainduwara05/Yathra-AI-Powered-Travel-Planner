import { useEffect } from 'react'
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import Footer from '../components/Footer'
import Logo from '../components/Logo'
import GlassCard from '../components/ui/GlassCard'

// Keep these true: when the app starts to store or share something new, change the text and the date.
const UPDATED = '2 January 2027'
const EMAIL = 'yathraaipoweredtravelplanner@gmail.com'

const PAGES = {
  terms: {
    title: 'Terms of Service',
    icon: FileText,
    intro: 'These are the rules for using YATHRA. By creating an account you agree to them.',
    sections: [
      ['What YATHRA does', [
        'YATHRA helps you plan trips in Sri Lanka: routes, weather, cost estimates, travel alerts and day plans, and a way to send booking requests to local businesses.',
        'YATHRA is a planning tool. We are not a travel agency, hotel, transport provider or insurer.',
      ]],
      ['Your account', [
        'Give your real name and an email address that is yours. Keep your password to yourself, and tell us if you think someone else uses your account.',
        'Traveller and partner accounts are separate. You are responsible for what is done with your account.',
        'If you are under 18, use YATHRA only with the permission of a parent or guardian.',
      ]],
      ['AI plans, prices and alerts', [
        'Plans and chat answers are made by AI and can be wrong. Distances, drive times, weather and costs are estimates, not promises.',
        'Travel alerts come from news sites and are sorted automatically. No alert does not mean that a place is safe.',
        'Check road, weather and safety information with official sources before you travel, above all in bad weather.',
      ]],
      ['Bookings with partners', [
        'A booking on YATHRA is a request. It counts only when the business accepts it.',
        'The agreement is between you and the business. It sets its own prices, and its own rules for payment, cancelling and refunds. YATHRA takes no payments.',
        'Businesses write their own listings. Being listed on YATHRA does not mean that we have inspected the business, so check what matters to you with them first.',
      ]],
      ['If you are a partner', [
        'List only a business you own or may act for. Keep prices, photos, contact details and free dates correct, and hold any licence your service needs.',
        'Use only photos you have the right to use. You allow YATHRA to show your listing and photos in the app.',
        'Answer booking requests honestly, honour the ones you accept, and use travellers’ details only for their booking.',
      ]],
      ['Fair use', [
        'Do not break the law, post false listings or reviews, harass others, try to get into other accounts, or overload or copy the service with automated tools.',
        'Reviews must be about your own visit. We may remove content or close accounts that break these rules.',
      ]],
      ['Changes and responsibility', [
        'YATHRA is offered as it is. It can have errors or be unavailable, and features can change.',
        'As far as the law allows, we are not responsible for losses that come from relying on estimates or AI answers, or from what a partner does or does not do. Nothing here takes away rights the law gives you.',
        'When we change these terms we change the date at the top. The laws of Sri Lanka apply.',
      ]],
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    icon: ShieldCheck,
    intro: 'What YATHRA knows about you, why, and who else gets to see it.',
    sections: [
      ['What we keep', [
        'Account: your name, email address and the type of account. Your password is stored only as a secure hash, so we cannot read it. If you use Google to log in, we get your name, email address and Google account ID from Google, never your Google password.',
        'Profile picture, if you add one: businesses you book with see it, and everyone sees it next to your reviews. Hidden data in it is removed. You can take it away at any time.',
        'Travel: your preferences, trips, notes, saved plans, booking requests (with the phone number and message you write) and reviews.',
        'Partners: the business details, prices, photos and blocked dates you add. Hidden data in photos, such as where they were taken, is removed.',
        'Safety: email codes (as a hash) and failed logins with the network (IP) address, kept for a short time to stop misuse.',
      ]],
      ['What we use it for', [
        'To run your account, make plans, pass on booking requests, and keep accounts safe. We do not sell your data and we show no advertising.',
        'To give you a better experience: we may use trip details, such as the route, dates, number of travellers, transport and costs, to train and improve the YATHRA model that predicts trip costs. We leave out your name, email address, phone number, notes and messages.',
      ]],
      ['Who else gets it', [
        'The business you send a booking request to sees your name, phone number, message, dates and number of guests.',
        'Anyone who opens a business on YATHRA can see its reviews, with the first name and last initial of the writer.',
        'Google: Gemini receives your trip details to write a plan, and, when you use YATHRA AI chat, your messages, name and preferences. Google Maps receives the places on your route. Do not type sensitive information into the chat.',
        'Our email service (Gmail) delivers codes and news about your bookings to your address. Weather comes from Open-Meteo, which gets only the location of the place, and map pictures load in your browser from OpenStreetMap.',
        'If you use voice in the chat, your browser’s own speech service turns it into text.',
      ]],
      ['Cookies and your browser', [
        'One cookie keeps you logged in, and another exists for a few minutes while you log in with Google. It goes away when you log out or close the browser. Your YATHRA AI chat and half-finished partner forms are kept in your browser tab until you close it. We use no tracking or advertising cookies.',
      ]],
      ['How long, and your choices', [
        'We keep your data while you have an account. You can change your name, preferences, trips and listings in the app.',
        'Travellers can delete their account under Profile, Security. You are logged out at once and can still keep the account for 10 days by logging in. After that nobody can log in to it or get it back.',
        'To get a copy of your data or have it deleted, email us from the address of your account.',
      ]],
      ['Security', [
        'Connections to the site are encrypted. Changing your password ends all other logins. No system is perfectly safe, so use a password you use nowhere else.',
      ]],
    ],
  },
}

const slug = (title) => title.toLowerCase().replace(/[^a-z]+/g, '-')

/** Terms of Service and Privacy Policy. */
export default function Legal({ page }) {
  const { title, icon: Icon, intro, sections } = PAGES[page]
  const other = page === 'terms' ? 'privacy' : 'terms'

  useEffect(() => {
    const before = document.title
    document.title = `${title} · YATHRA`
    return () => { document.title = before }
  }, [title])

  return (
    <div className="animate-page">
      <header className="container-page flex items-center justify-between py-6">
        <Logo />
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" />Home
        </Link>
      </header>
      <main className="container-page">
        <div className="max-w-3xl pt-6 sm:pt-10">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn"><Icon className="h-6 w-6" /></span>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">{title}</h1>
          <p className="mt-3 text-ink-soft sm:text-lg">{intro}</p>
          <p className="mt-2 text-sm text-ink-muted">Last updated: {UPDATED}</p>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[15rem_1fr]">
          <nav aria-label="On this page" className="glass sticky top-6 hidden rounded-3xl p-5 lg:block">
            <ol className="flex flex-col gap-2.5 text-sm font-semibold text-ink-soft">
              {sections.map(([heading]) => <li key={heading}><a href={`#${slug(heading)}`} className="transition hover:text-brand-700">{heading}</a></li>)}
            </ol>
          </nav>
          <GlassCard strong className="p-6 sm:p-10">
            {sections.map(([heading, lines]) => (
              <section key={heading} id={slug(heading)} className="mb-9 scroll-mt-6">
                <h2 className="text-lg font-extrabold text-ink sm:text-xl">{heading}</h2>
                <ul className="mt-3 flex flex-col gap-2.5">
                  {lines.map((line) => (
                    <li key={line} className="relative pl-5 text-[15px] leading-relaxed text-ink-soft before:absolute before:left-0 before:top-[0.65em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-brand-500">{line}</li>
                  ))}
                </ul>
              </section>
            ))}
            <p className="rounded-2xl bg-brand-50 px-5 py-4 text-sm text-ink-soft">
              Questions? Write to <a href={`mailto:${EMAIL}`} className="break-all font-bold text-brand-700 hover:underline">{EMAIL}</a>.
              {' '}See also our <Link to={`/${other}`} className="font-bold text-brand-700 hover:underline">{PAGES[other].title}</Link>.
            </p>
          </GlassCard>
        </div>
      </main>
      <Footer links={[['Home', '/'], ['Plan a trip', '/signup'], ['Log in', '/login'], ['For partners', '/partners']]} secondTitle="Legal" secondLinks={[['Terms of Service', '/terms'], ['Privacy Policy', '/privacy']]} />
    </div>
  )
}
