'use client'
import { useEffect } from 'react'

const TECHNICAL = /undefined|null|sql|supabase|fetch|json|token|exception|\bat \w|[{}_]/i

export default function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    if (!message) return
    const t = setTimeout(onClose, 6000)
    return () => clearTimeout(t)
  }, [message]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!message) return null
  return (
    <div role="alert" className="fixed inset-x-4 top-4 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-xl bg-navy px-4 py-3 text-sm text-ivory shadow-2xl">
      <span className="flex-1">{TECHNICAL.test(message) ? 'Something went wrong. Please try again.' : message}</span>
      <button type="button" aria-label="Dismiss" onClick={onClose}>✕</button>
    </div>
  )
}
