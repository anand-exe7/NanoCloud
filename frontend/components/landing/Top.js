import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, useScroll, useTransform } from 'framer-motion'
import { ArrowUpRight, ArrowDown, Check, Copy, Sparkles } from 'lucide-react'
import FlightDeck from './FlightDeck'
import RadarField from './RadarField'
import { BigRedButton } from './Chaos'
import { Logo, RepoLauncher, SectionHead, Reveal, ease } from './kit'
import { XRay } from './Wow'

const NAV = [
  { href: '#flight-path', label: 'How it works' },
  { href: '#guard', label: 'Guard' },
  { href: '#rollout', label: 'Rollout' },
  { href: '#recorder', label: 'Recorder' },
  { href: '#cli', label: 'CLI' },
  { href: '#checklist', label: 'Requirements' },
]

/* Floating capsule nav: reads the same on the dark hero and the paper sections. */
export function Nav() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return (
    <header className="fixed top-3 md:top-4 inset-x-0 z-50 px-3 md:px-5 pointer-events-none">
      <div
        className={`pointer-events-auto mx-auto flex items-center justify-between gap-4 rounded-full bg-ink/90 backdrop-blur-md border-2 pl-3 pr-1.5 h-[58px] transition-all duration-500 ${
          scrolled ? 'max-w-[980px] border-paper/15 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.6)]' : 'max-w-[1320px] border-transparent'
        }`}
      >
        <Link href="/" aria-label="Sentinel home">
          <Logo dark />
        </Link>
        <nav className="hidden lg:flex items-center gap-0.5">
          {NAV.map((n) => (
            <a
              key={n.href}
              href={n.href}
              className="whitespace-nowrap px-3.5 py-2 rounded-full text-[14px] font-medium text-paper/70 hover:bg-paper hover:text-ink transition-colors"
            >
              {n.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/login" className="hidden sm:inline-flex whitespace-nowrap px-4 py-2 text-[14px] font-semibold text-paper/80 hover:text-signal transition-colors">
            Sign in
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-signal text-white px-4 py-2.5 text-[14px] font-semibold hover:bg-paper hover:text-ink transition-colors"
          >
            Start deploying <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </header>
  )
}

/* ─────────────────────────  Kinetic headline  ─────────────────────────
   Each letter thins out as the cursor gets close, then springs back to
   full weight. Driven straight on the DOM, no re-renders.            */

const LINES = [
  { text: 'Push code.', cls: 'text-paper' },
  { text: 'Break things.', cls: 'text-paper/35', strike: true },
  { text: 'Land safely.', cls: 'text-signal' },
]

function useKinetic(rootRef) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (window.matchMedia('(hover: none)').matches) return
    const letters = Array.from(root.querySelectorAll('[data-k]'))
    const state = letters.map(() => 800)
    const mouse = { x: -9999, y: -9999 }
    let raf = 0
    const onMove = (e) => {
      mouse.x = e.clientX
      mouse.y = e.clientY
    }
    const onLeave = () => {
      mouse.x = -9999
      mouse.y = -9999
    }
    const tick = () => {
      raf = requestAnimationFrame(tick)
      for (let i = 0; i < letters.length; i++) {
        const r = letters[i].getBoundingClientRect()
        const d = Math.hypot(r.left + r.width / 2 - mouse.x, r.top + r.height / 2 - mouse.y)
        const target = d < 220 ? 800 - (1 - d / 220) * 600 : 800
        const next = state[i] + (target - state[i]) * 0.18
        if (Math.abs(next - state[i]) > 0.5) {
          state[i] = next
          letters[i].style.fontWeight = Math.round(next)
        }
      }
    }
    raf = requestAnimationFrame(tick)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [rootRef])
}

function Headline() {
  const ref = useRef(null)
  useKinetic(ref)
  return (
    <h1
      ref={ref}
      className="font-display font-extrabold tracking-[-0.06em] leading-[0.84] text-[clamp(3.6rem,10.4vw,10.5rem)]"
    >
      {LINES.map((l, i) => (
        <span key={l.text} className="block overflow-hidden pb-[0.07em] -mb-[0.07em] whitespace-nowrap">
          <motion.span
            className={`relative inline-block ${l.cls}`}
            initial={{ y: '108%', rotate: 4 }}
            animate={{ y: 0, rotate: 0 }}
            transition={{ duration: 1, delay: 0.15 + i * 0.13, ease }}
          >
            {Array.from(l.text).map((ch, k) => (
              <span key={k} data-k className="inline-block" style={{ fontWeight: 800 }}>
                {ch === ' ' ? ' ' : ch}
              </span>
            ))}
            {l.strike && (
              <motion.span
                aria-hidden="true"
                className="absolute left-[-2%] right-[-2%] top-[50%] h-[0.08em] bg-signal origin-left rounded-full"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.55, delay: 1.15, ease }}
              />
            )}
          </motion.span>
        </span>
      ))}
    </h1>
  )
}

function Clock() {
  const [t, setT] = useState(null)
  useEffect(() => {
    const on = () => setT(new Date().toISOString().slice(11, 19))
    on()
    const id = setInterval(on, 1000)
    return () => clearInterval(id)
  }, [])
  return <span className="tabular-nums">{t ?? '--:--:--'} UTC</span>
}

/* ─────────────────────────  Hero deck  ─────────────────────────
   Live cards floating around the big red button: a deploy ticking through
   its steps, an uptime card, and a crash-then-rollback toast.        */

const STEPS = ['Pre-flight Guard', 'docker build', 'Health 3/3', 'Live']

function useLoop(ms, n) {
  const [i, setI] = useState(0)
  useEffect(() => { const id = setInterval(() => setI((x) => (x + 1) % n), ms); return () => clearInterval(id) }, [ms, n])
  return i
}

function Float({ children, className, delay = 0, y = 8 }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1, y: [0, -y, 0] }}
      transition={{ opacity: { duration: 0.6, delay }, scale: { duration: 0.6, delay }, y: { duration: 5 + delay, repeat: Infinity, ease: 'easeInOut', delay } }}
      className={`absolute rounded-2xl border border-paper/15 bg-[#1c1c19]/85 backdrop-blur-md shadow-[0_20px_50px_-15px_rgba(0,0,0,0.8)] ${className}`}
    >
      {children}
    </motion.div>
  )
}

function DeployCard() {
  const step = useLoop(900, STEPS.length + 3)
  return (
    <div className="w-[230px] p-4">
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-paper/50">
        <span>deploy · storefront</span><span className="text-paper/70">a41f2c9</span>
      </div>
      <ul className="mt-3 space-y-1.5 font-mono text-[12px]">
        {STEPS.map((st, i) => {
          const done = i < step
          const now = i === step
          return (
            <li key={st} className={`flex items-center gap-2 transition-colors ${done ? 'text-paper' : now ? 'text-paper/80' : 'text-paper/30'}`}>
              <span className={`grid place-items-center w-4 h-4 rounded-full border ${done ? 'bg-go border-go' : now ? 'border-signal' : 'border-paper/25'}`}>
                {done ? <Check className="w-2.5 h-2.5 text-white" strokeWidth={4} /> : now ? <span className="w-1.5 h-1.5 rounded-full bg-signal animate-ping" /> : null}
              </span>
              {st}
            </li>
          )
        })}
      </ul>
      <div className="mt-3 h-1 rounded-full bg-paper/10 overflow-hidden">
        <motion.div animate={{ width: `${Math.min(100, (step / STEPS.length) * 100)}%` }} transition={{ duration: 0.5, ease }} className="h-full bg-signal" />
      </div>
    </div>
  )
}

function UptimeCard() {
  const n = useLoop(1400, 1000)
  const bars = Array.from({ length: 16 }, (_, i) => 30 + ((i * 37 + n * 13) % 60))
  return (
    <div className="w-[190px] p-4">
      <div className="font-mono text-[10px] uppercase tracking-wider text-paper/50">api · uptime</div>
      <div className="mt-1 font-display text-2xl font-extrabold text-paper">99.98%</div>
      <div className="mt-2 flex items-end gap-[3px] h-8">
        {bars.map((h, i) => (
          <motion.span key={i} animate={{ height: `${h}%` }} transition={{ duration: 0.6, ease }} className={`flex-1 rounded-sm ${i === 11 ? 'bg-signal' : 'bg-go/80'}`} />
        ))}
      </div>
      <div className="mt-2 font-mono text-[10px] text-paper/50">p95 42ms · 0 humans paged</div>
    </div>
  )
}

const TOASTS = [
  ['✕', 'text-signal', 'api v18 · exit 137 OOMKilled'],
  ['↺', 'text-go', 'Rolled back to v17 in 4.1s'],
  ['●', 'text-go', 'Autopsy saved · alert → #ops'],
]

function ToastCard() {
  const i = useLoop(2200, TOASTS.length)
  const [icon, tone, text] = TOASTS[i]
  return (
    <div className="w-[250px] px-4 py-3">
      <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="flex items-center gap-3 font-mono text-[12px] text-paper">
        <span className={`grid place-items-center w-7 h-7 rounded-full bg-paper/10 font-bold ${tone}`}>{icon}</span>
        {text}
      </motion.div>
    </div>
  )
}

function CliChip() {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText('npx sentinel-cloud up'); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch {}
  }
  return (
    <button type="button" onClick={copy}
      className="inline-flex items-center gap-2 rounded-full border border-paper/25 px-4 py-2.5 font-mono text-[13px] text-paper/80 hover:border-paper hover:text-paper transition-colors">
      <span className="text-signal">$</span> npx sentinel-cloud up
      {copied ? <Check className="w-3.5 h-3.5 text-go" /> : <Copy className="w-3.5 h-3.5 opacity-60" />}
    </button>
  )
}

const PROOF = [['4.1s', 'auto-rollback'], ['3×', 'health checks first'], ['6', 'failure playbooks'], ['0', 'YAML files']]

export function Hero() {
  const sectionRef = useRef(null)
  const buttonRef = useRef(null)
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end start'] })
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const m = window.matchMedia('(min-width: 1024px)')
    const on = () => setWide(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  const lift = useTransform(scrollYProgress, [0, 1], ['0%', wide ? '-18%' : '0%'])
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, wide ? 0.2 : 1])

  return (
    <section ref={sectionRef} className="relative ink-grid text-paper min-h-[100svh] overflow-hidden flex flex-col">
      <RadarField dark focus={buttonRef} />
      <XRay targetRef={sectionRef} />
      {/* vignette */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_60%,transparent_30%,rgba(18,18,16,0.85)_100%)]" />

      <motion.div style={{ y: lift, opacity: fade }} className="relative z-10 flex-1 flex flex-col max-w-[1320px] w-full mx-auto px-5 md:px-8 pt-[104px] md:pt-[120px] pb-10">
        {/* instrument strip */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="flex items-center justify-between gap-4 label-mono !text-[10.5px] text-paper/50 border-b border-paper/15 pb-3"
        >
          <span className="inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-go shadow-[0_0_10px_2px_rgba(19,128,74,0.9)]" />
            Self-hosted cloud · black box on board
          </span>
          <span className="hidden md:inline">Your VPS · Docker · nginx · HTTPS</span>
          <Clock />
        </motion.div>

        <div className="flex-1 grid lg:grid-cols-[1fr_auto] items-center gap-10 lg:gap-6 py-10 lg:py-6">
          <div>
            <motion.a
              href="#cli"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3, ease }}
              className="group mb-6 inline-flex items-center gap-2 rounded-full border border-paper/20 bg-paper/5 py-1 pl-1 pr-3 text-[13px] text-paper/80 hover:border-signal hover:text-paper transition-colors"
            >
              <span className="inline-flex items-center gap-1 rounded-full bg-signal px-2 py-0.5 text-[11px] font-bold text-white"><Sparkles className="w-3 h-3" /> New</span>
              Deploy from your terminal with the sentinel-cloud CLI
              <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </motion.a>
            <Headline />
          </div>
          <motion.div
            initial={{ opacity: 0, scale: 0.6, rotate: -30 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 120, damping: 14, delay: 0.7 }}
            className="relative justify-self-center lg:justify-self-end lg:self-end lg:mb-2"
          >
            {/* glow and the floating live cards (large screens only) */}
            <div aria-hidden="true" className="absolute inset-[-30%] rounded-full bg-[radial-gradient(circle,rgba(255,79,0,0.35),transparent_60%)] blur-2xl" />
            <div className="hidden xl:block">
              <Float className="-left-[270px] -top-[120px]" delay={1.1}><DeployCard /></Float>
              <Float className="-right-[20px] -top-[190px]" delay={1.4} y={10}><UptimeCard /></Float>
              <Float className="-left-[200px] -bottom-[40px]" delay={1.7} y={6}><ToastCard /></Float>
            </div>
            <BigRedButton innerRef={buttonRef} />
            <div className="absolute -left-2 sm:-left-40 -top-6 sm:top-6 hidden sm:block xl:hidden font-mono text-[12px] text-paper/60 text-right leading-snug">
              crash our site.
              <br />
              watch it heal.
              <svg viewBox="0 0 60 30" className="w-14 h-7 ml-auto mt-1 text-signal" aria-hidden="true">
                <path d="M2 4 C 20 4, 40 8, 54 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M46 24 L55 25 L53 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </motion.div>
        </div>

        <div className="grid md:grid-cols-[minmax(0,30rem)_1fr] gap-8 md:gap-12 items-end border-t border-paper/15 pt-7">
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.6, ease }}
            className="text-[17px] md:text-[19px] leading-[1.5] text-paper/70"
          >
            Paste a GitHub link, get a live HTTPS URL on your own server. When a release crashes, Sentinel{' '}
            <span className="text-paper font-semibold">records why</span>, <span className="text-paper font-semibold">rolls back</span> and{' '}
            <span className="text-paper font-semibold">pings your team</span>. Before you wake up.
            <span className="mt-6 grid grid-cols-4 gap-4 border-t border-paper/10 pt-5">
              {PROOF.map(([v, l]) => (
                <span key={l} className="block">
                  <span className="block font-display text-2xl md:text-3xl font-extrabold text-paper tracking-tight">{v}</span>
                  <span className="block font-mono text-[10.5px] uppercase tracking-wider text-paper/45 leading-tight mt-1">{l}</span>
                </span>
              ))}
            </span>
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.75, ease }}
            className="md:justify-self-end w-full max-w-xl"
          >
            <RepoLauncher dark />
            <div className="mt-4 flex flex-wrap items-center gap-3 md:justify-end">
              <span className="font-mono text-[11px] uppercase tracking-wider text-paper/40">or self-host in one line</span>
              <CliChip />
            </div>
          </motion.div>
        </div>
      </motion.div>

      <a
        href="#live"
        className="hidden md:flex absolute left-1/2 -translate-x-1/2 bottom-5 z-10 items-center gap-2 label-mono !text-[10px] text-paper/40 hover:text-paper transition-colors"
      >
        <ArrowDown className="w-3.5 h-3.5 animate-bounce" /> Scroll for the flight
      </a>
    </section>
  )
}

/* ─────────────────────────  Crossing caution tapes  ───────────────────────── */

const EVENTS = [
  ['●', 'storefront v42 live · https'],
  ['■', 'Guard blocked an AWS key in config/prod.js'],
  ['✕', 'api v18 exit 137 OOMKilled'],
  ['↺', 'api rolled back to v17'],
  ['●', 'autopsy aut_7f3c saved'],
  ['●', 'alert sent → #ops'],
  ['▲', 'Dockerfile runs as root · warning'],
  ['●', 'preview pr-112 live'],
  ['●', 'TLS certificate issued · docs.acme.dev'],
]

function Tape({ tone, reverse, className }) {
  const row = [...EVENTS, ...EVENTS]
  const skin = tone === 'signal' ? 'bg-signal text-ink border-ink' : 'bg-paper text-ink border-ink'
  return (
    <div className={`absolute -left-[5%] -right-[5%] border-y-[3px] py-3.5 overflow-hidden ${skin} ${className}`}>
      <div className={`flex w-max ${reverse ? 'animate-[marquee_44s_linear_infinite_reverse]' : 'animate-marquee'}`}>
        {row.map(([icon, text], i) => (
          <span key={i} className="flex items-center gap-3 px-6 font-mono text-[14px] font-semibold uppercase tracking-wide whitespace-nowrap">
            <span>{icon}</span>
            <span>{text}</span>
            <span className="opacity-40 pl-6">✦</span>
          </span>
        ))}
      </div>
    </div>
  )
}

export function Ticker() {
  return (
    <div className="relative h-[150px] md:h-[170px] bg-paper overflow-hidden" aria-label="Example events">
      <div className="absolute inset-x-0 top-0 h-1/2 bg-ink" />
      <Tape tone="paper" reverse className="top-1/2 -translate-y-1/2 rotate-[3deg]" />
      <Tape tone="signal" className="top-1/2 -translate-y-1/2 -rotate-[2.5deg] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]" />
    </div>
  )
}

/* ─────────────────────────  Live simulation  ───────────────────────── */

export function Live() {
  return (
    <section id="live" className="relative py-24 md:py-32 bg-paper paper-grid scroll-mt-24">
      <div className="max-w-[1320px] mx-auto px-5 md:px-8 grid lg:grid-cols-[0.85fr_1.15fr] gap-14 lg:gap-20 items-center">
        <div>
          <SectionHead
            code="§ 00"
            label="Live feed"
            title={<>One flight. Push, crash, <span className="text-signal">recover.</span></>}
            kicker="This deck simulates one Sentinel release on loop: a clean deploy, a bad push that runs out of memory, and the rollback that follows without anyone touching a keyboard."
          />
          <Reveal delay={0.15}>
            <div className="mt-10 grid grid-cols-3 border-2 border-ink rounded-2xl overflow-hidden bg-card shadow-hard-sm">
              {[
                ['3', 'health checks before traffic'],
                ['0', 'humans paged to roll back'],
                ['1', 'VPS is all it needs'],
              ].map(([n, l], i) => (
                <div key={l} className={`p-4 ${i < 2 ? 'border-r-2 border-ink' : ''}`}>
                  <div className="font-display text-[44px] font-extrabold tracking-[-0.05em] leading-none">{n}</div>
                  <div className="mt-2 text-[12.5px] leading-snug text-ink-2">{l}</div>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 60, rotate: 3 }}
          whileInView={{ opacity: 1, y: 0, rotate: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.9, ease }}
          className="min-w-0"
        >
          <FlightDeck />
        </motion.div>
      </div>
    </section>
  )
}
