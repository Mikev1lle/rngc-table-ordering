import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { logAccessAudit, MANAGER_COOKIE } from '@/lib/managerAuth'

export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    return NextResponse.json(
      { ok: false, error: 'Supabase Auth is not configured in this environment.' },
      { status: 503 }
    )
  }

  try {
    const body = (await req.json()) as { email?: string; password?: string }
    const email = String(body.email || '').trim().toLowerCase()
    const password = String(body.password || '')
    if (!email || !password) {
      return NextResponse.json({ ok: false, error: 'Enter your email and password.' }, { status: 400 })
    }

    const authClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await authClient.auth.signInWithPassword({ email, password })
    if (error || !data.session || !data.user) {
      await logAccessAudit({
        req,
        actorEmail: email,
        action: 'manager_login',
        target: '/api/manager/session',
        statusCode: 401,
        metadata: { reason: 'invalid_credentials' },
      })
      return NextResponse.json({ ok: false, error: 'Invalid email or password.' }, { status: 401 })
    }

    const db = getSupabaseAdmin()
    if (!db) {
      return NextResponse.json({ ok: false, error: 'Service role unavailable.' }, { status: 503 })
    }

    const { data: profile } = await db
      .from('manager_profiles')
      .select('user_id, email, role, active')
      .eq('user_id', data.user.id)
      .maybeSingle()

    if (!profile || !profile.active || !['owner', 'manager'].includes(profile.role)) {
      await logAccessAudit({
        req,
        actorUserId: data.user.id,
        actorEmail: data.user.email || email,
        action: 'manager_login',
        target: '/api/manager/session',
        statusCode: 403,
        metadata: { reason: 'not_active_manager_profile' },
      })
      return NextResponse.json(
        { ok: false, error: 'Access denied. Account is not listed as an active manager.' },
        { status: 403 }
      )
    }

    await logAccessAudit({
      req,
      actorUserId: profile.user_id,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'manager_login',
      target: '/api/manager/session',
      statusCode: 200,
    })

    const res = NextResponse.json({ ok: true, profile })
    res.cookies.set(MANAGER_COOKIE, data.session.access_token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: Math.max(60, data.session.expires_in || 3600),
    })
    return res
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid login request.' }, { status: 400 })
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set(MANAGER_COOKIE, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
  return res
}
