import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { requireManagerAuth } from '@/lib/managerAuth'

export async function GET(req: Request) {
  const auth = await requireManagerAuth(req, 'read_audit_logs', '/api/manager/audit-logs')
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status })
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 })

  const { data, error } = await db
    .from('access_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) {
    return NextResponse.json({ ok: false, error: 'Failed to load audit logs.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true, logs: data || [] }, { headers: { 'Cache-Control': 'no-store' } })
}
