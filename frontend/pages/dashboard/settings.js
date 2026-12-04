// Account settings: who you are and the GitHub connection. Data: GET /users/me, POST /auth/github/disconnect.
import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { toast } from 'sonner'
import { CircleCheck } from 'lucide-react'
import AppShell from '@/components/shell/AppShell'
import { PageHeader, PageLoading, ErrorAlert, RoleBadge, Github } from '@/components/shell/parts'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import api from '@/lib/api'
import { useGuard, useAuth } from '@/lib/AuthContext'
import { formatDate } from '@/lib/utils'

const GITHUB_ERRORS = {
  not_authenticated: 'You must be signed in to connect GitHub.',
  session_expired: 'Your session expired. Sign in again and retry.',
  callback_failed: 'Connecting GitHub failed. Please try again.',
  missing_code: 'GitHub did not return an authorization code.',
}

function Field({ label, children }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-center">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm">{children}</span>
    </div>
  )
}

export default function SettingsPage() {
  useGuard()
  const { role } = useAuth()
  const router = useRouter()
  const [me, setMe] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const { github, github_error } = router.query

  useEffect(() => { api.getMe().then(setMe).catch(() => setMe({})) }, [])

  const disconnect = async () => {
    setBusy(true)
    try {
      await api.disconnectGithub()
      setMe(m => ({ ...m, github_id: null, github_username: null }))
      toast.success('GitHub disconnected')
    } catch (e) { toast.error(e.message || 'Could not disconnect') } finally { setBusy(false); setConfirm(false) }
  }

  if (!me) return <AppShell title="Settings"><PageLoading /></AppShell>

  return (
    <AppShell title="Settings">
      <PageHeader title="Settings" description="Your account and connected services." />

      {github === 'connected' && (
        <Alert className="mb-4 border-success/30 bg-success-soft text-success">
          <CircleCheck /><AlertDescription className="text-success">GitHub is connected.</AlertDescription>
        </Alert>
      )}
      <ErrorAlert>{github_error ? (GITHUB_ERRORS[github_error] || `GitHub error: ${github_error}`) : ''}</ErrorAlert>

      <div className="grid gap-6">
        <Card>
          <CardHeader><CardTitle>Account</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <Field label="Username"><span className="font-medium">{me.username || '—'}</span></Field>
            <Field label="Email">{me.email || '—'}</Field>
            <Field label="Role"><RoleBadge role={role} /></Field>
            {me.created_at && <Field label="Member since">{formatDate(me.created_at)}</Field>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>GitHub</CardTitle>
            <CardDescription>Import repositories and deploy automatically when you push.</CardDescription>
          </CardHeader>
          <CardContent>
            {me.github_username ? (
              <div className="flex items-center gap-3 rounded-lg border bg-muted/50 px-4 py-3">
                <Github className="size-5" />
                <span className="flex-1 font-medium">{me.github_username}</span>
                <span className="inline-flex items-center gap-1.5 text-sm text-success"><CircleCheck className="size-4" /> Connected</span>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Not connected.</p>
            )}
          </CardContent>
          <CardFooter className="border-t">
            {me.github_username
              ? <Button variant="outline" onClick={() => setConfirm(true)}>Disconnect</Button>
              : <Button asChild><a href={`${process.env.NEXT_PUBLIC_API_URL || ''}/auth/github`}><Github /> Connect GitHub</a></Button>}
          </CardFooter>
        </Card>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect GitHub?</AlertDialogTitle>
            <AlertDialogDescription>Sentinel stops reading your repositories. Your GitHub account itself is not changed.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={disconnect} disabled={busy}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  )
}
