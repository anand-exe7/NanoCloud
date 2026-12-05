// The old Security page (made-up API key and a JWT badge) is replaced by the security audit. Kept as a redirect so old links still work.
import { useEffect } from 'react'
import { useRouter } from 'next/router'

export default function Redirect() {
  const router = useRouter()
  useEffect(() => { router.replace('/admin/audit-scan') }, [router])
  return null
}
