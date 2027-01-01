import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { logAccessAudit, requireManagerAuth } from '@/lib/managerAuth'

export async function DELETE(req: Request) {
  const auth = await requireManagerAuth(req, 'clear_all_orders', '/api/manager/orders')
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status })
  }

  if (auth.profile.role !== 'owner') {
    await logAccessAudit({
      req,
      actorUserId: auth.profile.user_id,
      actorEmail: auth.profile.email,
      actorRole: auth.profile.role,
      action: 'clear_all_orders',
      target: '/api/manager/orders',
      statusCode: 403,
      metadata: { reason: 'owner_role_required' },
    })
    return NextResponse.json(
      { ok: false, error: 'Forbidden. Only the Owner role can clear all orders.' },
      { status: 403 }
    )
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: false, error: 'Database unavailable.' }, { status: 503 })

  const { error } = await db
    .from('orders')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000')

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }

  await logAccessAudit({
    req,
    actorUserId: auth.profile.user_id,
    actorEmail: auth.profile.email,
    actorRole: auth.profile.role,
    action: 'clear_all_orders',
    target: '/api/manager/orders',
    statusCode: 200,
  })

  return NextResponse.json({ ok: true })
}
