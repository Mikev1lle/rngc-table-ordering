import crypto from 'crypto'
import { cookies } from 'next/headers'

export const STAFF_COOKIE = 'rngc_staff_session'

function getSecret(): string {
  const secret = process.env.STAFF_SESSION_SECRET
  if (secret && secret.length >= 32) return secret
  if (process.env.NODE_ENV !== 'production') return 'RNGC1906_DEV_SECRET'
  throw new Error('STAFF_SESSION_SECRET must be set to at least 32 characters in production')
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function signSessionToken(): string {
  const exp = Date.now() + 12 * 60 * 60 * 1000 // 12 hours
  const payload = `staff:${exp}`
  const sig = crypto
    .createHmac('sha256', getSecret())
    .update(payload)
    .digest('hex')
  return `${payload}.${sig}`
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, sig] = parts
  const expectedSig = crypto
    .createHmac('sha256', getSecret())
    .update(payload)
    .digest('hex')
  if (!timingSafeEqualStr(sig, expectedSig)) return false
  const exp = Number(payload.split(':')[1])
  return Number.isFinite(exp) && Date.now() < exp
}

export async function isStaffAuthenticated(): Promise<boolean> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value
  return verifySessionToken(token)
}
