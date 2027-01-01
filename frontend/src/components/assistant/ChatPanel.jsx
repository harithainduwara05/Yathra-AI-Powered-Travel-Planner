import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, Mic, MicOff, RotateCcw, Send, Van, Volume2, VolumeX, X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../lib/api'
import { useSlow } from '../../lib/useSlow'

const STORE_KEY = 'yathra_ai_chat'

const VOICE_LANGS = [
  { value: 'en-US', label: 'English' },
  { value: 'si-LK', label: 'සිංහල' },
]

const SUGGESTIONS = [
  'Where should I go in Sri Lanka this month?',
  'Plan a 3-day trip to Kandy and Nuwara Eliya for 4 people',
  'Mata Ella trip ekak plan karanna, budget eka 100000',
  'How much does a Yala safari trip from Colombo cost?',
]

const SpeechRecognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)

const timeOf = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '')

/** **bold** inside a line, rendered as React elements (never as HTML). */
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? <strong key={i} className="font-bold text-ink">{part.slice(2, -2)}</strong>
      : part,
  )
}

/** The small markdown subset YATHRA AI is asked to use: paragraphs, "- " bullets (nested), **bold**. */
function Rich({ text }) {
  const blocks = []
  for (const line of text.split('\n')) {
    const m = line.match(/^(\s*)[-*•]\s+(.*)$/)
    if (m) {
      const level = Math.min(Math.floor(m[1].replace(/\t/g, '  ').length / 2), 2)
      const last = blocks.at(-1)
      const item = { level, text: m[2] }
      if (last?.type === 'list') last.items.push(item)
      else blocks.push({ type: 'list', items: [item] })
    } else if (line.trim()) {
      blocks.push({ type: 'p', text: line.replace(/^#+\s*/, '') })
    }
  }
  return (
    <div className="flex flex-col gap-2">
      {blocks.map((b, i) =>
        b.type === 'p' ? <p key={i}>{inline(b.text)}</p> : (
          <ul key={i} className="flex flex-col gap-1.5">
            {b.items.map((it, j) => (
              <li key={j} className="flex gap-2" style={{ paddingLeft: `${it.level * 1}rem` }}>
                <span className={`mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full ${it.level ? 'bg-brand-300' : 'bg-brand-500'}`} />
                <span>{inline(it.text)}</span>
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  )
}

const plain = (text) => text.replace(/\*\*/g, '').replace(/^\s*[-*•]\s+/gm, '').replace(/#+\s*/g, '')

function speak(text, lang) {
  if (!window.speechSynthesis) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(plain(text))
  // Sinhala script needs a Sinhala voice; Singlish and English read fine with an English one
  const sinhalaScript = /[\u0D80-\u0DFF]/.test(text)
  u.lang = sinhalaScript ? 'si-LK' : lang === 'si-LK' ? 'en-US' : lang
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-').startsWith(u.lang.slice(0, 2)))
  if (voice) u.voice = voice
  window.speechSynthesis.speak(u)
}

function loadChat(userId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY))
    if (saved?.userId === userId) return saved
  } catch { /* start fresh */ }
  return { userId, messages: [], history: [] }
}

function BotAvatar({ className = 'h-8 w-8', pulse = false }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn ${className}`}>
      <Van className={`h-[55%] w-[55%] -scale-x-100 ${pulse ? 'animate-pulse' : ''}`} />
    </span>
  )
}

function IconButton({ label, onClick, children, active = false }) {
  return (
    <button
      type="button" onClick={onClick} aria-label={label} title={label}
      className={`grid h-9 w-9 place-items-center rounded-full transition ${active ? 'bg-brand-100 text-brand-700' : 'text-ink-soft hover:bg-white hover:text-ink'}`}
    >
      {children}
    </button>
  )
}

/** YATHRA AI in a side panel. Stays mounted while closed, so the chat survives page changes. */
export default function ChatPanel({ open, onClose }) {
  const { user } = useAuth()
  const [chat, setChat] = useState(() => loadChat(user?.id))
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const slow = useSlow(busy)
  const [error, setError] = useState('')
  const [usage, setUsage] = useState(null) // { limit, left } for today; limit null = no limit
  const [listening, setListening] = useState(false)
  const [voiceLang, setVoiceLang] = useState('en-US')
  const [readAloud, setReadAloud] = useState(false)
  const recognizer = useRef(null)
  const endRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => { sessionStorage.setItem(STORE_KEY, JSON.stringify(chat)) }, [chat])
  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [open, chat.messages.length, busy])
  useEffect(() => {
    if (open) api.chatUsage().then(setUsage).catch(() => {}) // only a hint: the server decides
  }, [open])
  useEffect(() => {
    if (!open) {
      recognizer.current?.abort()
      window.speechSynthesis?.cancel()
      return
    }
    const t = setTimeout(() => inputRef.current?.focus(), 250) // after the slide-in
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey) }
  }, [open, onClose])

  const usedUp = Boolean(usage?.limit) && usage.left === 0

  async function send(text, { voice = false } = {}) {
    const message = text.trim()
    if (!message || busy || usedUp) return
    setError('')
    setInput('')
    setBusy(true)
    setChat((c) => ({ ...c, messages: [...c.messages, { role: 'user', text: message, voice, at: Date.now() }] }))
    try {
      const res = await api.chat({ message, history: chat.history, voice })
      setUsage(res.usage)
      setChat((c) => ({
        ...c,
        history: res.history,
        messages: [...c.messages, { role: 'ai', text: res.reply, actions: res.actions, at: Date.now() }],
      }))
      if (voice || readAloud) speak(res.reply, voiceLang)
    } catch (err) {
      if (err.status === 429 && usage) setUsage({ ...usage, left: 0 })
      else setError(err.message)
      setInput(message)
      setChat((c) => ({ ...c, messages: c.messages.slice(0, -1) }))
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  function toggleMic() {
    if (listening) {
      recognizer.current?.stop()
      return
    }
    window.speechSynthesis?.cancel()
    const rec = new SpeechRecognition()
    rec.lang = voiceLang
    rec.interimResults = true
    rec.continuous = false
    let finalText = ''
    rec.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript
        else interim += e.results[i][0].transcript
      }
      setInput(finalText + interim)
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed') setError('Microphone access is blocked. Allow it in the browser to talk to YATHRA AI.')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setError(`Voice input failed (${e.error}).`)
    }
    rec.onend = () => {
      setListening(false)
      if (finalText.trim()) send(finalText, { voice: true })
    }
    recognizer.current = rec
    setError('')
    setListening(true)
    rec.start()
  }

  function reset() {
    recognizer.current?.abort()
    window.speechSynthesis?.cancel()
    setChat({ userId: user?.id, messages: [], history: [] })
    setError('')
    setInput('')
  }

  const empty = chat.messages.length === 0
  const firstName = user?.full_name?.split(' ')[0]

  return (
    <aside
      aria-label="YATHRA AI chat"
      aria-hidden={!open}
      inert={!open}
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#f4faf9]/95 shadow-glass-lg backdrop-blur-2xl transition-transform duration-300 ease-out
        sm:inset-auto sm:bottom-3 sm:right-3 sm:top-3 sm:w-[26rem] sm:rounded-[1.75rem] sm:border sm:border-white/80
        ${open ? 'translate-x-0' : 'translate-x-[calc(100%+1.5rem)]'}`}
    >
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-ink/5 bg-white/70 px-4 py-3">
        <BotAvatar className="h-10 w-10" pulse={busy} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-extrabold leading-tight text-ink">YATHRA AI</p>
          <p className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span className={`h-1.5 w-1.5 rounded-full ${busy ? 'animate-pulse bg-amber-500' : listening ? 'animate-pulse bg-rose-500' : 'bg-emerald-500'}`} />
            {busy ? (slow ? 'Still working, many people are asking…' : 'Thinking…') : listening ? 'Listening…' : usage?.limit ? `${usage.left} of ${usage.limit} messages left today` : 'Sri Lanka travel assistant'}
          </p>
        </div>
        <IconButton
          label={readAloud ? 'Stop reading replies aloud' : 'Read replies aloud'} active={readAloud}
          onClick={() => { setReadAloud(!readAloud); window.speechSynthesis?.cancel() }}
        >
          {readAloud ? <Volume2 className="h-[18px] w-[18px]" /> : <VolumeX className="h-[18px] w-[18px]" />}
        </IconButton>
        {!empty && <IconButton label="New chat" onClick={reset}><RotateCcw className="h-[18px] w-[18px]" /></IconButton>}
        <IconButton label="Close" onClick={onClose}><X className="h-5 w-5" /></IconButton>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {empty ? (
          <div className="flex flex-col">
            <div className="rounded-3xl bg-gradient-to-br from-brand-600 to-teal-600 p-5 text-white shadow-btn">
              <Van className="h-7 w-7 -scale-x-100 opacity-90" />
              <p className="mt-3 text-lg font-extrabold leading-snug">Ayubowan{firstName ? `, ${firstName}` : ''}!</p>
              <p className="mt-1 text-sm text-white/85">
                Tell me where, when, who is coming and your budget. I will plan the route, check the weather,
                predict the cost and save the trip for you.
              </p>
              <p className="mt-3 text-xs text-white/70">English, සිංහල or Singlish · type or tap the mic</p>
            </div>
            <p className="mb-2 mt-5 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">Try asking</p>
            <div className="flex flex-col gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s} onClick={() => send(s)} disabled={usedUp}
                  className="disabled:opacity-50 group flex items-center justify-between gap-3 rounded-2xl bg-white/80 px-4 py-3 text-left text-sm font-semibold text-ink-soft ring-1 ring-ink/5 transition hover:bg-white hover:text-brand-700"
                >
                  {s}
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-muted transition group-hover:text-brand-600" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="flex flex-col gap-4">
            {chat.messages.map((m, i) => {
              const prev = chat.messages[i - 1]
              const grouped = prev?.role === m.role
              return m.role === 'user' ? (
                <li key={i} className="flex flex-col items-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-white shadow-btn">
                    <p className="whitespace-pre-wrap">{m.voice && <Mic className="mr-1 inline h-3.5 w-3.5 opacity-80" />}{m.text}</p>
                  </div>
                  <span className="mt-1 pr-1 text-[10px] text-ink-muted">{timeOf(m.at)}</span>
                </li>
              ) : (
                <li key={i} className="flex gap-2">
                  {grouped ? <span className="w-7 shrink-0" /> : <BotAvatar className="mt-0.5 h-7 w-7" />}
                  <div className="min-w-0 max-w-[88%]">
                    <div className="rounded-2xl rounded-tl-md bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink-soft shadow-glass ring-1 ring-ink/5">
                      <Rich text={m.text} />
                      {m.actions?.filter((a) => a.type === 'trip_created').map((a) => (
                        <Link
                          key={a.trip_id} to={`/dashboard/trips/${a.trip_id}`}
                          className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-brand-50 px-3 py-2.5 text-[13px] font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100"
                        >
                          <span className="min-w-0">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-brand-600">Saved to My trips</span>
                            <span className="block truncate">{a.title}</span>
                          </span>
                          <ArrowRight className="h-4 w-4 shrink-0" />
                        </Link>
                      ))}
                    </div>
                    <div className="mt-1 flex items-center gap-3 pl-1 text-[10px] text-ink-muted">
                      <span>{timeOf(m.at)}</span>
                      <button onClick={() => speak(m.text, voiceLang)} className="inline-flex items-center gap-1 font-semibold hover:text-brand-700">
                        <Volume2 className="h-3 w-3" />Listen
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
            {busy && (
              <li className="flex gap-2">
                <BotAvatar className="mt-0.5 h-7 w-7" pulse />
                <div className="flex items-center gap-1 rounded-2xl rounded-tl-md bg-white px-4 py-3.5 shadow-glass ring-1 ring-ink/5" aria-label="YATHRA AI is thinking">
                  {[0, 150, 300].map((d) => (
                    <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-brand-400" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </div>
              </li>
            )}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      {error && <p className="mx-4 mb-2 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">{error}</p>}

      {usedUp && (
        <p role="status" className="mx-4 mb-2 rounded-xl bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800">
          You’ve used all {usage.limit} messages for today. You can chat again after midnight.
        </p>
      )}

      {/* Composer */}
      <form onSubmit={(e) => { e.preventDefault(); send(input) }} className="border-t border-ink/5 bg-white/70 px-3 pb-3 pt-2.5">
        <div className="flex items-end gap-2 rounded-[1.4rem] bg-white p-1.5 ring-1 ring-ink/10 focus-within:ring-2 focus-within:ring-brand-400">
          {SpeechRecognition && (
            <button
              type="button" onClick={toggleMic} disabled={busy || usedUp}
              aria-label={listening ? 'Stop listening' : 'Talk to YATHRA AI'}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition disabled:opacity-50 ${
                listening ? 'animate-pulse bg-rose-500 text-white' : 'text-brand-700 hover:bg-brand-50'
              }`}
            >
              {listening ? <MicOff className="h-[18px] w-[18px]" /> : <Mic className="h-[18px] w-[18px]" />}
            </button>
          )}
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
            placeholder={listening ? 'Listening…' : 'Ask YATHRA AI…'}
            className="max-h-28 min-h-9 flex-1 resize-none bg-transparent px-1.5 py-2 text-sm text-ink outline-none placeholder:text-ink-muted"
          />
          <button
            type="submit" disabled={busy || usedUp || !input.trim()} aria-label="Send"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-30"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 px-2 text-[10.5px] text-ink-muted">
          {SpeechRecognition ? (
            <label className="flex items-center gap-1">
              Voice
              <select value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)} className="rounded bg-transparent font-semibold text-ink-soft outline-none">
                {VOICE_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </label>
          ) : (
            <span>Voice needs Chrome or Edge</span>
          )}
          <span>Costs are estimates. Check before booking.</span>
        </div>
      </form>
    </aside>
  )
}
