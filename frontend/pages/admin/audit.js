// The audit log and its tamper check are now on Activity. Kept as a redirect so old links still work.
import { useEffect } from 'react'
import { useRouter } from 'next/router'

export default function Redirect() {
  const router = useRouter()
  useEffect(() => { router.replace('/admin/trail') }, [router])
  return null
}
