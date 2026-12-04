// Alert channels for one app. Data: GET/PUT /apps/:repo/alerts, test via POST /apps/:repo/alerts/test.
// Webhook URLs come back masked ("https://hooks.slack.com/…ab12"); sending the mask back keeps the saved secret.
import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Send } from 'lucide-react'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { ErrorAlert } from '@/components/shell/parts'
import api from '@/lib/api'
import { useAuth } from '@/lib/AuthContext'

const EVENT_LABELS = {
  crash: 'The app crashes',
  rolled_back: 'A deployment is rolled back',
  deploy_failed: 'A deployment fails',
  quarantine: 'The app is quarantined',
}

export default function AlertSettings({ repoName }) {
  const { can } = useAuth()
  const canManage = can('app.manage', repoName) // viewers can read the settings but not change them
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!repoName) return
    api.getAlertSettings(repoName)
      .then(s => setForm({
        slack_url: s.slack_url || '', discord_url: s.discord_url || '',
        enabled_events: s.enabled_events || [], status_page_public: !!s.status_page_public,
        available_events: s.available_events || Object.keys(EVENT_LABELS),
      }))
      .catch(e => setError(e.message))
  }, [repoName])

  if (!form) return <Card><CardContent>{error ? <ErrorAlert className="mb-0">{error}</ErrorAlert> : <span className="text-sm text-muted-foreground">Loading…</span>}</CardContent></Card>

  const set = (patch) => setForm(f => ({ ...f, ...patch }))
  const toggleEvent = (e) => set({ enabled_events: form.enabled_events.includes(e) ? form.enabled_events.filter(x => x !== e) : [...form.enabled_events, e] })

  const save = async () => {
    setBusy('save'); setError('')
    try {
      const s = await api.saveAlertSettings(repoName, {
        slack_url: form.slack_url, discord_url: form.discord_url,
        enabled_events: form.enabled_events, status_page_public: form.status_page_public,
      })
      set({ slack_url: s.slack_url, discord_url: s.discord_url, enabled_events: s.enabled_events, status_page_public: s.status_page_public })
      toast.success('Alert settings saved')
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const test = async () => {
    setBusy('test'); setError('')
    try { const r = await api.sendTestAlert(repoName); toast.success(`Test sent to ${r.channels.join(' and ')}`) }
    catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const statusHref = `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/status/${encodeURIComponent(repoName)}`

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Where to send alerts</CardTitle>
          <CardDescription>Leave a field empty to remove that channel. Saved URLs are hidden for safety.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="slack">Slack webhook URL</Label>
            <Input id="slack" autoComplete="off" placeholder="https://hooks.slack.com/services/…" value={form.slack_url} disabled={!canManage} onChange={e => set({ slack_url: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="discord">Discord webhook URL</Label>
            <Input id="discord" autoComplete="off" placeholder="https://discord.com/api/webhooks/…" value={form.discord_url} disabled={!canManage} onChange={e => set({ discord_url: e.target.value })} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>When to send them</CardTitle>
          <CardDescription>Crash alerts include the autopsy and a one-click rollback link that works for 24 hours.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {form.available_events.map(e => (
            <label key={e} className="flex items-center gap-3 text-sm">
              <Checkbox checked={form.enabled_events.includes(e)} disabled={!canManage} onCheckedChange={() => toggleEvent(e)} />
              {EVENT_LABELS[e] || e}
            </label>
          ))}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardContent className="flex items-start gap-4">
          <Switch id="status-page" checked={form.status_page_public} disabled={!canManage} onCheckedChange={v => set({ status_page_public: v })} />
          <div className="grid gap-1">
            <Label htmlFor="status-page">Public status page</Label>
            <p className="text-sm text-muted-foreground">
              Anyone with the link sees whether the app is up and a short list of recent incidents. Never logs, variables or commits.
              {form.status_page_public && <> <a href={statusHref} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">Open status page</a></>}
            </p>
          </div>
        </CardContent>
        <CardFooter className="flex-wrap gap-2 border-t">
          {canManage ? (
            <>
              <Button onClick={save} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</Button>
              <Button variant="outline" onClick={test} disabled={!!busy}><Send /> {busy === 'test' ? 'Sending…' : 'Send test alert'}</Button>
            </>
          ) : <span className="text-sm text-muted-foreground">You can see these settings but not change them.</span>}
          {error && <span className="text-sm text-destructive">{error}</span>}
        </CardFooter>
      </Card>
    </div>
  )
}
