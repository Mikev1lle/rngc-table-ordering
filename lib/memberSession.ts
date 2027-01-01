import crypto from 'crypto'
import { cookies } from 'next/headers'

export const MEMBER_COOKIE = 'rngc_member_session'
function secret() {
  const value = process.env.STAFF_SESSION_SECRET
  if (value && value.length >= 32) return value
  if (process.env.NODE_ENV !== 'production') return 'RNGC1906_DEV_SECRET'
  throw new Error('STAFF_SESSION_SECRET must be configured.')
}
export function createMemberToken(memberNo: string) {
  const payload = `${memberNo}:${Date.now() + 30 * 60 * 1000}`
  const signature = crypto.createHmac('sha256', secret()).update(payload).digest('hex')
  return `${payload}.${signature}`
}
export async function getVerifiedMemberNo(): Promise<string | null> {
  const token = (await cookies()).get(MEMBER_COOKIE)?.value
  if (!token) return null
  const [memberNo, expText, signature, extra] = token.split(/[:.]/)
  if (!memberNo || !expText || !signature || extra || !/^\d+$/.test(expText)) return null
  const payload = `${memberNo}:${expText}`
  const expected = crypto.createHmac('sha256', secret()).update(payload).digest()
  let given: Buffer
  try { given = Buffer.from(signature, 'hex') } catch { return null }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected) || Date.now() >= Number(expText)) return null
  return memberNo
}
