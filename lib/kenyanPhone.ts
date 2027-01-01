export function normalizeKenyanPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  let canonical = digits
  if (digits.length === 10 && /^(07|01)/.test(digits)) canonical = `254${digits.slice(1)}`
  else if (digits.length === 9 && /^[71]/.test(digits)) canonical = `254${digits}`
  return /^254[17]\d{8}$/.test(canonical) ? canonical : null
}
