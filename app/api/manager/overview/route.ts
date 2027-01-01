import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { logAccessAudit, requireManagerAuth } from '@/lib/managerAuth'

export async function GET(req: Request) {
  const auth = await requireManagerAuth(req, 'read_overview', '/api/manager/overview')
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status })
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 })

  const [ordersRes, reviewsRes, logsRes] = await Promise.all([
    db.from('orders').select('*').order('created_at', { ascending: false }).limit(250),
    db.from('service_reviews').select('*').order('created_at', { ascending: false }).limit(100),
    db.from('access_audit_logs').select('*').order('created_at', { ascending: false }).limit(50),
  ])

  const orders = ordersRes.data || []
  const activeOrders = orders.filter((o) => o.status !== 'Cancelled')
  const cancelledOrders = orders.filter((o) => o.status === 'Cancelled')
  const totalRevenue = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0)
  const mpesaTotal = activeOrders
    .filter((o) => o.method !== 'member_account')
    .reduce((s, o) => s + Number(o.total || 0), 0)
  const memberTotal = activeOrders
    .filter((o) => o.method === 'member_account')
    .reduce((s, o) => s + Number(o.total || 0), 0)
  const totalTips = activeOrders.reduce((s, o) => s + Number(o.tip_kes || 0), 0)

  await logAccessAudit({
    req,
    actorUserId: auth.profile.user_id,
    actorEmail: auth.profile.email,
    actorRole: auth.profile.role,
    action: 'read_overview',
    target: '/api/manager/overview',
    statusCode: 200,
    metadata: { orderCount: orders.length },
  })

  return NextResponse.json(
    {
      ok: true,
      profile: auth.profile,
      summary: {
        totalRevenue,
        mpesaTotal,
        memberTotal,
        totalTips,
        activeCount: activeOrders.length,
        cancelledCount: cancelledOrders.length,
      },
      orders,
      cancelledOrders,
      reviews: reviewsRes.data || [],
      auditLogs: logsRes.data || [],
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
