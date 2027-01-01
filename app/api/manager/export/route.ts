import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { logAccessAudit, requireManagerAuth } from '@/lib/managerAuth'

export async function GET(req: Request) {
  const auth = await requireManagerAuth(req, 'export_csv', '/api/manager/export')
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status })
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 })

  const { data, error } = await db
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500)

  if (error) {
    return NextResponse.json({ ok: false, error: 'Failed to export orders.' }, { status: 500 })
  }

  const orders = data || []
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const headers = [
    'Order ID',
    'Time',
    'Area',
    'Seat/Table',
    'Customer',
    'Method',
    'Reference',
    'Items',
    'Split Ways',
    'Waiter Note',
    'Tip (KES)',
    'Total (KES)',
    'Status',
    'Cancel Reason',
  ]
  const rows = orders.map((o) => [
    o.id,
    new Date(o.created_at).toLocaleString('en-KE'),
    o.seating_area || 'Clubhouse',
    o.table_no,
    o.member_no ? `Member #${o.member_no}` : 'Guest',
    o.method === 'member_account' ? 'Member Card' : 'M-Pesa',
    o.reference || '',
    Array.isArray(o.items) ? o.items.map((i: { qty: number; name: string }) => `${i.qty}x ${i.name}`).join('; ') : '',
    o.split_ways || 1,
    o.waiter_note || '',
    o.tip_kes || 0,
    o.total || 0,
    o.status,
    o.cancel_reason || '',
  ])
  const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n')

  await logAccessAudit({
    req,
    actorUserId: auth.profile.user_id,
    actorEmail: auth.profile.email,
    actorRole: auth.profile.role,
    action: 'export_csv',
    target: '/api/manager/export',
    statusCode: 200,
    metadata: { rowCount: orders.length },
  })

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="rngc-manager-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
