import Link from 'next/link'
import { motion } from 'framer-motion'
import { Check, Minus, FileCode2, Plug, HeartPulse, UserX, ArrowUpRight } from 'lucide-react'
import { Reveal, SectionHead, RepoLauncher, Logo, ease } from './kit'

/* ─────────────────────────  Compare  ───────────────────────── */

const ROWS = [
  ['A release crashes', 'A red status badge and raw logs', 'An autopsy: reason, exit code, logs, memory, and the diff that caused it'],
  ['Getting back up', 'Find the last good build and redeploy by hand', 'Automatic rollback, plus a one-click rollback link in the alert'],
  ['A secret gets committed', 'It ships, then you rotate keys in a panic', 'Blocked before the build, and blanked out of the logs'],
  ['Shipping a new version', 'Hope the new container comes up', 'Traffic moves only after 3 health checks pass'],
  ['Where it runs', 'Their cloud, priced per seat', 'Your own VPS, no per-seat pricing'],
]

export function Compare() {
  return (
    <section className="relative py-28 md:py-40 bg-paper">
      <div className="max-w-[1320px] mx-auto px-5 md:px-8">
        <SectionHead
          code="§ 05"
          label="Why Sentinel"
          title={<>Others tell you it broke. Sentinel tells you <span className="underline decoration-signal decoration-[6px] underline-offset-[10px]">why</span>, and fixes it.</>}
        />
        <Reveal delay={0.1}>
          <div className="mt-16 panel overflow-hidden">
            <div className="hidden md:grid grid-cols-[0.8fr_1fr_1.2fr] border-b-2 border-ink">
              <div className="px-6 py-4 label-mono text-mute">When…</div>
              <div className="px-6 py-4 label-mono text-mute border-l-2 border-ink">A typical hosting platform</div>
              <div className="px-6 py-4 label-mono font-bold text-white bg-signal border-l-2 border-ink">Sentinel</div>
            </div>
            {ROWS.map(([when, them, us], i) => (
              <motion.div
                key={when}
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.06 }}
                className={`grid md:grid-cols-[0.8fr_1fr_1.2fr] ${i < ROWS.length - 1 ? 'border-b-2 border-ink' : ''}`}
              >
                <div className="px-6 pt-5 md:py-5 font-display text-[20px] font-bold tracking-[-0.02em]">{when}</div>
                <div className="px-6 py-3 md:py-5 md:border-l-2 border-ink flex items-start gap-3 text-[15px] text-ink-2">
                  <Minus className="w-4 h-4 mt-1 shrink-0 text-mute" /> {them}
                </div>
                <div className="px-6 pb-5 md:py-5 md:border-l-2 border-ink flex items-start gap-3 text-[15px] font-medium bg-signal/[0.06]">
                  <span className="mt-0.5 grid place-items-center w-5 h-5 rounded-full bg-ink text-paper shrink-0"><Check className="w-3 h-3" strokeWidth={3} /></span>
                  {us}
                </div>
              </motion.div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/* ─────────────────────────  Checklist (requirements)  ───────────────────────── */

const ITEMS = [
  { icon: FileCode2, t: 'A Dockerfile', d: 'At the root of the repo. Sentinel builds it on every push.' },
  { icon: Plug, t: 'A port', d: 'Your app listens on the port you set (default 3000). Sentinel maps it for you.' },
  { icon: HeartPulse, t: 'A health check', d: 'GET /api/health, or a path you choose, returns 200. Three passes before traffic moves.' },
  { icon: UserX, t: 'No root user', d: 'Containers run as uid 1000 with no-new-privileges and capabilities dropped.' },
]

export function Checklist() {
  return (
    <section id="checklist" className="relative py-28 md:py-40 bg-paper-2 border-y-2 border-ink">
      <div className="max-w-[1320px] mx-auto px-5 md:px-8 grid lg:grid-cols-[0.9fr_1.1fr] gap-16 items-start">
        <div className="lg:sticky lg:top-28">
          <SectionHead
            code="§ 07"
            label="Pre-flight checklist"
            title={<>Four boxes to tick. Then you&apos;re cleared.</>}
            kicker="That's everything your app needs to fly on Sentinel. No config files, no YAML, no buildpacks to learn."
          />
        </div>
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between px-6 py-3 border-b-2 border-ink bg-ink text-paper">
            <span className="label-mono font-bold">Checklist · your-app</span>
            <span className="label-mono text-paper/60">4 / 4</span>
          </div>
          {ITEMS.map((it, i) => (
            <div key={it.t} className={`flex items-start gap-5 px-6 py-6 ${i < ITEMS.length - 1 ? 'border-b-2 border-dashed border-line' : ''}`}>
              <motion.span
                initial={{ backgroundColor: 'rgba(0,0,0,0)', scale: 0.8 }}
                whileInView={{ backgroundColor: '#13804A', scale: 1 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ delay: 0.2 + i * 0.25, duration: 0.3, ease }}
                className="mt-1 grid place-items-center w-8 h-8 rounded-lg border-2 border-ink shrink-0"
              >
                <motion.span
                  initial={{ opacity: 0, scale: 0 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ delay: 0.35 + i * 0.25, type: 'spring', stiffness: 400, damping: 14 }}
                >
                  <Check className="w-4 h-4 text-white" strokeWidth={3.5} />
                </motion.span>
              </motion.span>
              <div className="flex-1">
                <div className="flex items-center gap-3">
                  <it.icon className="w-5 h-5 text-signal" strokeWidth={2} />
                  <h3 className="font-display text-[24px] font-bold tracking-[-0.02em]">{it.t}</h3>
                </div>
                <p className="mt-1.5 text-[15.5px] leading-relaxed text-ink-2">{it.d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ─────────────────────────  Final CTA + footer  ───────────────────────── */

export function FinalCTA() {
  return (
    <section className="relative ink-grid text-paper overflow-hidden">
      <div className="max-w-[1320px] mx-auto px-5 md:px-8 pt-28 md:pt-40 pb-20">
        <Reveal>
          <div className="label-mono text-paper/50">Tower to all apps</div>
        </Reveal>
        <h2 className="mt-6 font-display font-extrabold tracking-[-0.06em] leading-[0.85] text-[clamp(3.6rem,13vw,12.5rem)]">
          <Reveal as="span" className="block">Cleared for</Reveal>
          <Reveal as="span" delay={0.08} className="block text-signal">takeoff.</Reveal>
        </h2>
        <div className="mt-14 grid md:grid-cols-[1.2fr_1fr] gap-10 items-end">
          <Reveal delay={0.15}>
            <RepoLauncher dark />
          </Reveal>
          <Reveal delay={0.2} className="md:justify-self-end">
            <Link href="/login" className="inline-flex items-center gap-2 text-[17px] font-semibold text-paper hover:text-signal transition-colors">
              Sign in to your dashboard <ArrowUpRight className="w-5 h-5" />
            </Link>
          </Reveal>
        </div>
      </div>

      {/* oversized wordmark */}
      <div className="relative border-t-2 border-paper/15 overflow-hidden">
        <div aria-hidden="true" className="select-none font-display font-extrabold tracking-[-0.07em] leading-[0.78] text-[24vw] text-paper/[0.06] text-center translate-y-[12%]">
          sentinel
        </div>
      </div>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="bg-ink text-paper border-t-2 border-paper/15">
      <div className="max-w-[1320px] mx-auto px-5 md:px-8 py-8 flex flex-col md:flex-row gap-6 items-start md:items-center justify-between">
        <Logo dark />
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-[14px] text-paper/60">
          <a href="#flight-path" className="hover:text-paper">How it works</a>
          <a href="#recorder" className="hover:text-paper">Flight Recorder</a>
          <a href="#checklist" className="hover:text-paper">Requirements</a>
          <Link href="/login" className="hover:text-paper">Sign in</Link>
        </div>
        <div className="label-mono !text-[10px] text-paper/40">Self-hosted · built on Docker + nginx</div>
      </div>
    </footer>
  )
}
