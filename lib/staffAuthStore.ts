import crypto from 'crypto'
import { getSupabaseAdmin } from './supabaseAdmin'
import { timingSafeEqualStr } from './adminSession'

let memPasswordHash: string | null = null
let memOtp: { hash: string; expiresAt: number; attempts: number } | null = null

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyHashedSecret(plain: string, stored: string): boolean {
  const parts = stored.split(':')
  if (parts.length !== 2) return false
  const [salt, hex] = parts
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex')
  return timingSafeEqualStr(derived, hex)
}

async function getSetting(key: string): Promise<string | null> {
  const db = getSupabaseAdmin()
  if (!db) return null
  const { data, error } = await db
    .from('app_settings')
    .select('value')
    .eq('key', key)
    .maybeSingle()
  if (error || !data) return null
  return data.value as string
}

async function setSetting(key: string, value: string): Promise<boolean> {
  const db = getSupabaseAdmin()
  if (!db) return false
  const { error } = await db
    .from('app_settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  return !error
}

export async function verifyStoredStaffPassword(password: string): Promise<boolean> {
  if (!password) return false
  const dbHash = await getSetting('staff_password_hash')
  if (dbHash) return verifyHashedSecret(password, dbHash)
  if (memPasswordHash) return verifyHashedSecret(password, memPasswordHash)
  const fallback = process.env.STAFF_ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'RNGC1906')
  return timingSafeEqualStr(password, fallback)
}

export async function updateStaffPassword(newPassword: string): Promise<void> {
  const hashed = hashSecret(newPassword)
  memPasswordHash = hashed
  await setSetting('staff_password_hash', hashed)
}

export async function saveOtp(code: string): Promise<void> {
  const payload = {
    hash: hashSecret(code),
    expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
    attempts: 0,
  }
  memOtp = payload
  await setSetting('staff_otp', JSON.stringify(payload))
}

export async function verifyAndConsumeOtp(
  code: string
): Promise<{ ok: boolean; error?: string }> {
  const rawDb = await getSetting('staff_otp')
  const record = rawDb
    ? (JSON.parse(rawDb) as { hash: string; expiresAt: number; attempts: number })
    : memOtp

  if (!record) {
    return { ok: false, error: 'No active OTP. Request a new code first.' }
  }
  if (Date.now() > record.expiresAt) {
    return { ok: false, error: 'OTP expired. Request a new code.' }
  }
  if (record.attempts >= 5) {
    return { ok: false, error: 'Too many wrong OTP attempts. Request a new code.' }
  }

  if (!verifyHashedSecret(code, record.hash)) {
    const next = { ...record, attempts: record.attempts + 1 }
    memOtp = next
    await setSetting('staff_otp', JSON.stringify(next))
    return { ok: false, error: 'Invalid OTP code.' }
  }

  memOtp = null
  await setSetting('staff_otp', '')
  return { ok: true }
}
