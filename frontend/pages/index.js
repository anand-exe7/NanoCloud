import { useEffect } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useAuth } from '../lib/AuthContext'
import { Nav, Hero, Ticker, Live } from '../components/landing/Top'
import { FlightPath, Guard, Rollout, Recorder } from '../components/landing/Features'
import { Compare, FromTerminal, Checklist, FinalCTA, Footer } from '../components/landing/Bottom'
import { CrashProvider } from '../components/landing/Chaos'
import { Airspace } from '../components/landing/Airspace'
import { ScrollProgress, CursorRadar, VelocityMarquee, ControlTower } from '../components/landing/Extras'
import { BootIntro, ClickBurst, Wordmark } from '../components/landing/Wow'
import { WhyWeBuilt, Architecture, Security } from '../components/landing/Story'

export default function LandingPage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && user) router.replace('/dashboard')
  }, [user, loading, router])

  return (
    <>
      <Head>
        <title>Sentinel · Self-hosted deploys with a black box</title>
        <meta
          name="description"
          content="Paste a GitHub link, get a live HTTPS URL on your own server. When a release crashes, Sentinel records why, rolls back on its own and alerts your team."
        />
      </Head>
      <CrashProvider>
      <div className="min-h-screen bg-paper text-ink overflow-x-clip">
        <BootIntro />
        <ClickBurst />
        <ScrollProgress />
        <CursorRadar />
        <Nav />
        <main>
          <Hero />
          <Ticker />
          <WhyWeBuilt />
          <Live />
          <FlightPath />
          <Guard />
          <Rollout />
          <Recorder />
          <Architecture />
          <Compare />
          <Airspace />
          <VelocityMarquee />
          <ControlTower />
          <Security />
          <FromTerminal />
          <Checklist />
          <Wordmark />
          <FinalCTA />
        </main>
        <Footer />
      </div>
      </CrashProvider>
    </>
  )
}
