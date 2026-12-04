// The activity log now lives in the admin area (same data, with filters and export).
// Kept as a redirect so old links still work.
import { useEffect } from 'react'
import { useRouter } from 'next/router'

export default function Redirect() {
  const router = useRouter()
  useEffect(() => { router.replace('/admin/trail') }, [router])
  return null
}
