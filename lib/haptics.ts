export function vibrateTap(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {}
}

/** Subtle single pulse when arming a two-step action (e.g. Call Waiter? confirmation). */
export function hapticArm(): void {
  vibrateTap([12])
}

/** Distinct double confirmation pulse when executing a confirmed action. */
export function hapticDoubleConfirm(): void {
  vibrateTap([18, 55, 22])
}

/** Distinct error pattern for failed authentication and validation attempts. */
export function hapticError(): void {
  vibrateTap([45, 50, 45, 50, 80])
}
