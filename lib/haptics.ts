export function vibrateTap(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {}
}

export function hapticArm(): void {
  vibrateTap([12])
}

export function hapticDoubleConfirm(): void {
  vibrateTap([18, 55, 22])
}

export function hapticError(): void {
  vibrateTap([45, 50, 45, 50, 80])
}
