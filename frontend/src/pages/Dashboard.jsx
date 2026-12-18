import { ArrowLeft, LogOut, Sparkles } from 'lucide-react'
import Logo from '../components/Logo'
import Button from '../components/ui/Button'
import GlassCard from '../components/ui/GlassCard'
import { useAuth } from '../context/AuthContext'

// Placeholder shown after login; trip planning features come next.
export default function Dashboard() {
  const { user, logout } = useAuth()

  return (
    <div className="relative isolate min-h-[100svh] animate-page overflow-hidden">
      <img src="/images/nuwara-eliya.jpg" alt="" aria-hidden className="absolute inset-0 -z-20 h-full w-full scale-110 object-cover blur-2xl" />
      <div className="absolute inset-0 -z-10 bg-[#eef6f5]/60" />

      <header className="container-page flex items-center justify-between py-5">
        <Logo />
        <Button onClick={logout} variant="outline" size="sm"><LogOut className="h-4 w-4" />Log out</Button>
      </header>

      <main className="container-page py-12">
        <GlassCard strong className="max-w-2xl p-8 sm:p-10">
          <span className="eyebrow"><Sparkles className="h-3.5 w-3.5" />Signed in as {user.email}</span>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Ayubowan, {user.full_name.split(' ')[0]}!
          </h1>
          <p className="mt-3 text-ink-soft">
            Your account is ready. The AI trip planner is being built and will appear here soon.
          </p>
          <Button to="/" variant="glass" className="mt-8"><ArrowLeft className="h-4 w-4" />Back to home</Button>
        </GlassCard>
      </main>
    </div>
  )
}
