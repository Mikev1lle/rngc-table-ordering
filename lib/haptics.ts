export function vibrateTap(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {}
}

/** Subtle single pulse when arming a two-step action (e.g. Call Waiter? confirmation). */
export function hapticArm(): void {
  vibrateTap(15)
}

/** Distinct double confirmation pulse when executing a confirmed action. */
export function hapticDoubleConfirm(): void {
  vibrateTap([25, 45, 25])
}
