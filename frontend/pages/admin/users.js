// The user list now lives on Members. Kept as a redirect so old links still work.
import { useEffect } from 'react'
import { useRouter } from 'next/router'

export default function Redirect() {
  const router = useRouter()
  useEffect(() => { router.replace('/admin/members') }, [router])
  return null
}
