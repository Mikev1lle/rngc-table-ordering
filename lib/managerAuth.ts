import { cookies } from 'next/headers'
import { getSupabaseAdmin } from './supabaseAdmin'
import { getClientIp } from './rateLimit'

export const MANAGER_COOKIE = 'rngc_manager_token'

export type ManagerProfile = {
  user_id: string
  email: string
  role: 'owner' | 'manager'
  active: boolean
}

export type ManagerAuthResult = {
  ok: boolean
  profile?: ManagerProfile
  status?: 401 | 403 | 503
  error?: string
}

export async function logAccessAudit(params: {
  req?: Request
  actorUserId?: string | null
  actorEmail?: string | null
  actorRole?: string | null
  action: string
  target: string
  statusCode: number
  metadata?: Record<string, unknown>
}): Promise<void> {
  try {
    const db = getSupabaseAdmin()
    if (!db) return
    await db.from('access_audit_logs').insert({
      actor_user_id: params.actorUserId || null,
      actor_email: params.actorEmail || null,
      actor_role: params.actorRole || null,
      action: params.action,
      target: params.target,
      status_code: params.statusCode,
      metadata: params.metadata || {},
      ip: params.req ? getClientIp(params.req) : null,
    })
  } catch {
    // Non-fatal so audit logging never crashes an already-handled auth check
  }
}

export async function requireManagerAuth(
  req: Request,
  action: string,
  target: string
): Promise<ManagerAuthResult> {
  const db = getSupabaseAdmin()
  if (!db) {
    return {
      ok: false,
      status: 503,
      error: 'Manager authentication requires Supabase to be configured.',
    }
  }

  const authHeader = req.headers.get('authorization') || ''
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''
  const cookieToken = (await cookies()).get(MANAGER_COOKIE)?.value || ''
  const token = bearerToken || cookieToken

  if (!token) {
    await logAccessAudit({
      req,
      action,
      target,
      statusCode: 401,
      metadata: { reason: 'missing_token' },
    })
    return { ok: false, status: 401, error: 'Authentication required. Sign in with Supabase Manager credentials.' }
  }

  const { data: userData, error: userErr } = await db.auth.getUser(token)
  if (userErr || !userData?.user) {
    await logAccessAudit({
      req,
      action,
      target,
      statusCode: 401,
      metadata: { reason: 'invalid_token' },
    })
    return { ok: false, status: 401, error: 'Invalid or expired manager session.' }
  }

  const user = userData.user
  const { data: profile, error: profErr } = await db
    .from('manager_profiles')
    .select('user_id, email, role, active')
    .eq('user_id', user.id)
    .maybeSingle()

  if (profErr || !profile || !profile.active || !['owner', 'manager'].includes(profile.role)) {
    await logAccessAudit({
      req,
      actorUserId: user.id,
      actorEmail: user.email || null,
      action,
      target,
      statusCode: 403,
      metadata: { reason: 'not_active_manager_profile' },
    })
    return {
      ok: false,
      status: 403,
      error: 'Forbidden. Your account is not an active Manager in manager_profiles.',
    }
  }

  return {
    ok: true,
    profile: profile as ManagerProfile,
  }
}
