'use client'
import { useId } from 'react'
import type { ReactNode } from 'react'
import { vibrateTap } from '@/lib/haptics'

type Props = {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  className?: string
  ariaLabel?: string
  type?: 'button' | 'submit'
}

/**
 * Triggers native iOS 17.4+ Safari Taptic Engine feedback via <input type="checkbox" switch />
 * wrapped in a <label>, plus navigator.vibrate() on Android.
 */
export default function HapticButton({
  children,
  onClick,
  disabled,
  className = '',
  ariaLabel,
  type = 'button',
}: Props) {
  const id = useId()
  const switchAttr = { switch: '' } as Record<string, string>

  if (disabled) {
    return (
      <button type={type} disabled aria-label={ariaLabel} className={className}>
        {children}
      </button>
    )
  }

  return (
    <label
      htmlFor={id}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      onClick={() => {
        vibrateTap(12)
        onClick?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          vibrateTap(12)
          onClick?.()
        }
      }}
      className={`cursor-pointer select-none active:scale-[0.97] transition-transform ${className}`}
    >
      <input id={id} type="checkbox" {...switchAttr} className="sr-only" readOnly tabIndex={-1} />
      {children}
    </label>
  )
}
