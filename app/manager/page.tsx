'use client'
import { useEffect, useState } from 'react'
import { Download, Lock, LogOut, RefreshCw, ShieldAlert, ShieldCheck, Star, Trash2 } from 'lucide-react'
import TopBar from '@/components/TopBar'
import RngcLogo from '@/components/RngcLogo'
import { kes } from '@/lib/data'
import type { Order } from '@/lib/orders'
import type { ServiceReview } from '@/lib/reviews'
import { hapticError } from '@/lib/haptics'

type ManagerProfile = {
  user_id: string
  email: string
  role: 'owner' | 'manager'
  active: boolean
}

type AuditLog = {
  id: string
  actor_email: string | null
  actor_role: string | null
  action: string
  target: string
  status_code: number
  ip: string | null
  created_at: string
}

type OverviewData = {
  profile: ManagerProfile
  summary: {
    totalRevenue: number
    mpesaTotal: number
    memberTotal: number
    totalTips: number
    activeCount: number
    cancelledCount: number
  }
  orders: Order[]
  cancelledOrders: Order[]
  reviews: ServiceReview[]
  auditLogs: AuditLog[]
}

export default function ManagerPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authErr, setAuthErr] = useState('')
  const [authShake, setAuthShake] = useState(false)
  const [checking, setChecking] = useState(true)
  const [data, setData] = useState<OverviewData | null>(null)
  const [tab, setTab] = useState<'reports' | 'voids' | 'audit'>('reports')
  const [actionMsg, setActionMsg] = useState('')
  const [actionErr, setActionErr] = useState('')
  const [clearing, setClearing] = useState(false)

  const loadOverview = async () => {
    const res = await fetch('/api/manager/overview', { cache: 'no-store' })
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      setData(null)
      if (res.status === 403) {
        const j = (await res.json().catch(() => ({}))) as { error?: string }
        setAuthErr(j.error || 'Forbidden: active Manager profile required.')
      }
      return false
    }
    if (!res.ok) return false
    const json = (await res.json()) as OverviewData
    setData(json)
    return true
  }

  useEffect(() => {
    loadOverview().finally(() => setChecking(false))
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthBusy(true)
    setAuthErr('')
    try {
      const res = await fetch('/api/manager/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok || !json.ok) {
        hapticError()
        setAuthErr(json.error || `Sign-in failed (${res.status}).`)
        setAuthShake(false)
        window.requestAnimationFrame(() => setAuthShake(true))
        window.setTimeout(() => setAuthShake(false), 360)
        return
      }
      setPassword('')
      await loadOverview()
    } catch {
      hapticError()
      setAuthErr('Network error while signing in.')
      setAuthShake(false)
      window.requestAnimationFrame(() => setAuthShake(true))
      window.setTimeout(() => setAuthShake(false), 360)
    } finally {
      setAuthBusy(false)
    }
  }

  const handleLogout = async () => {
    await fetch('/api/manager/session', { method: 'DELETE' }).catch(() => {})
    setData(null)
    setActionMsg('')
    setActionErr('')
  }

  const handleExportCsv = async () => {
    setActionErr('')
    const res = await fetch('/api/manager/export', { cache: 'no-store' })
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string }
      setActionErr(j.error || 'Could not export CSV.')
      return
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `rngc-manager-orders-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    setActionMsg('CSV export downloaded and logged.')
    void loadOverview()
  }

  const handleClearAll = async () => {
    if (!window.confirm('Clear all orders permanently? This action is restricted to Owner and logged.')) return
    setClearing(true)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch('/api/manager/orders', { method: 'DELETE' })
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok || !j.ok) {
        setActionErr(j.error || `Could not clear orders (${res.status}).`)
        return
      }
      setActionMsg('All orders cleared and recorded in audit logs.')
      await loadOverview()
    } finally {
      setClearing(false)
    }
  }

  if (checking) return <div className="min-h-[100dvh] bg-[#FAF9F6]" />

  if (!data) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B2D5B] p-4">
        <div className="w-full max-w-sm rounded-2xl border border-gold/40 bg-ivory p-7 text-center shadow-2xl">
          <RngcLogo className="mx-auto h-16 w-16" />
          <h1 className="mt-3 font-display text-3xl font-bold text-navy">Manager Console</h1>
          <p className="mt-1 text-xs text-ink/70">
            Supabase Auth • Active <span className="font-mono">manager_profiles</span> Required
          </p>

          <form onSubmit={handleLogin} className={`mt-6 space-y-3 text-left ${authShake ? 'rngc-auth-shake' : ''}`}>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-navy">
                Manager Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="manager@royalnairobigc.com"
                className="w-full rounded-md border border-navy/25 bg-[#FAF9F6] px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-navy">
                Password
              </label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-3 text-ink/50" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-md border border-navy/25 bg-[#FAF9F6] py-2.5 pl-9 pr-3 text-sm"
                />
              </div>
            </div>
            {authErr && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {authErr}
              </p>
            )}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-md bg-gold py-2.5 text-sm font-semibold text-navy hover:brightness-110 disabled:opacity-50"
            >
              {authBusy ? 'Verifying...' : 'Sign In as Manager'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  const voteCount = data.reviews.length
  const avgRating = voteCount
    ? (data.reviews.reduce((s, r) => s + r.rating, 0) / voteCount).toFixed(1)
    : '—'

  return (
    <div className="min-h-[100dvh] bg-[#FAF9F6]">
      <TopBar manager />
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-navy/15 pb-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'reports', label: 'Revenue & Tips' },
              { id: 'voids', label: `Voids / Cancelled (${data.summary.cancelledCount})` },
              { id: 'audit', label: `Access Audit (${data.auditLogs.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as 'reports' | 'voids' | 'audit')}
                className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                  tab === t.id
                    ? 'bg-navy text-gold shadow-sm'
                    : 'border border-navy/25 bg-ivory text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-navy/10 px-3 py-1 text-xs font-semibold text-navy">
              <ShieldCheck size={14} />
              {data.profile.email} ({data.profile.role})
            </span>
            <button
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1 rounded-md border border-navy/25 bg-ivory px-3 py-1.5 text-xs font-semibold text-navy hover:border-gold"
            >
              <RefreshCw size={13} />
              Refresh
            </button>
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-gold hover:brightness-110"
            >
              <Download size={13} />
              Export CSV
            </button>
            {data.profile.role === 'owner' && (
              <button
                onClick={handleClearAll}
                disabled={clearing}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <Trash2 size={13} />
                {clearing ? 'Clearing...' : 'Clear All'}
              </button>
            )}
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-md border border-navy/25 bg-ivory px-3 py-1.5 text-xs font-semibold text-navy hover:border-gold"
            >
              <LogOut size={13} />
              Sign Out
            </button>
          </div>
        </div>

        {actionMsg && (
          <p className="mb-4 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800">
            {actionMsg}
          </p>
        )}
        {actionErr && (
          <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">
            {actionErr}
          </p>
        )}

        {tab === 'reports' && (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-navy/10 bg-white p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">Shift Revenue</p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">{kes(data.summary.totalRevenue)}</p>
              </div>
              <div className="rounded-xl border border-navy/10 bg-white p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">M-Pesa Sales</p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">{kes(data.summary.mpesaTotal)}</p>
              </div>
              <div className="rounded-xl border border-navy/10 bg-white p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">Member Billing</p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">{kes(data.summary.memberTotal)}</p>
              </div>
              <div className="rounded-xl border border-gold/40 bg-gold/10 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-navy/75">Full Tip Pool</p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">{kes(data.summary.totalTips)}</p>
              </div>
              <div className="col-span-2 rounded-xl border border-navy/10 bg-white p-4 sm:col-span-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">Service Rating</p>
                <p className="mt-1 flex items-center gap-1 font-display text-2xl font-bold text-navy">
                  <Star size={16} className="fill-gold text-gold" />
                  {avgRating} <span className="text-xs font-normal text-ink/60">({voteCount})</span>
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-navy/10 bg-white">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="border-b border-navy/10 bg-[#F3EFE6] text-[11px] uppercase tracking-wider text-navy">
                  <tr>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Split</th>
                    <th className="px-4 py-3 text-right">Tip</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy/10">
                  {data.orders.map((o) => (
                    <tr key={o.id} className={o.status === 'Cancelled' ? 'bg-red-50/40' : ''}>
                      <td className="px-4 py-2.5">
                        {new Date(o.created_at).toLocaleString('en-KE', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-navy">
                        {o.seating_area || 'Clubhouse'} | Table {o.table_no}
                      </td>
                      <td className="px-4 py-2.5">
                        {o.method === 'member_account' ? `Member #${o.member_no || ''}` : 'M-Pesa'}
                      </td>
                      <td className="px-4 py-2.5">{o.status}</td>
                      <td className="px-4 py-2.5">{o.split_ways && o.split_ways > 1 ? `${o.split_ways}x` : '1x'}</td>
                      <td className="px-4 py-2.5 text-right">{kes(Number(o.tip_kes || 0))}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-navy">{kes(Number(o.total || 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'voids' && (
          <div className="space-y-3">
            {data.cancelledOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-navy/20 bg-ivory p-10 text-center text-sm text-ink/60">
                No voids or cancelled orders recorded.
              </div>
            ) : (
              data.cancelledOrders.map((o) => (
                <div key={o.id} className="rounded-xl border border-red-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-navy">
                      {o.seating_area || 'Clubhouse'} | Table {o.table_no} • Ref {o.reference || o.id}
                    </p>
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                      Cancelled
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink/75">
                    {o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-red-700">
                    Reason: {o.cancel_reason || 'Not specified'} • {kes(Number(o.total || 0))}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'audit' && (
          <div className="overflow-x-auto rounded-2xl border border-navy/10 bg-white">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-navy/10 bg-[#F3EFE6] text-[11px] uppercase tracking-wider text-navy">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">HTTP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {data.auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-ink/60">
                      No audit events yet.
                    </td>
                  </tr>
                ) : (
                  data.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5">
                        {new Date(log.created_at).toLocaleString('en-KE')}
                      </td>
                      <td className="px-4 py-2.5 font-medium">{log.actor_email || 'Anonymous'}</td>
                      <td className="px-4 py-2.5">{log.actor_role || '—'}</td>
                      <td className="px-4 py-2.5 font-mono">{log.action}</td>
                      <td className="px-4 py-2.5 font-mono text-ink/70">{log.target}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            log.status_code >= 400
                              ? 'bg-red-100 text-red-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {log.status_code >= 400 && <ShieldAlert size={11} />}
                          {log.status_code}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  )
}
