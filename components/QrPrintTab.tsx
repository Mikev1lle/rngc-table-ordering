'use client'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Printer, Wifi } from 'lucide-react'
import RngcLogo from './RngcLogo'
import { SEATING_AREAS } from '@/lib/data'
import type { AreaId } from '@/lib/data'

type CardItem = {
  area: AreaId
  areaLabel: string
  unit: string
  num: number
  url: string
  qrDataUrl: string
}

export default function QrPrintTab() {
  const [baseUrl, setBaseUrl] = useState('https://rngc-table-ordering.vercel.app')
  const [wifiName, setWifiName] = useState('RNGC-Guest')
  const [wifiPassword, setWifiPassword] = useState('KaribuRoyal1906')
  const [showWifi, setShowWifi] = useState(true)
  const [filter, setFilter] = useState<'all' | AreaId>('all')
  const [cards, setCards] = useState<CardItem[]>([])

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
      setBaseUrl(window.location.origin)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const cleanBase = baseUrl.replace(/\/+$/, '')
    const list: Omit<CardItem, 'qrDataUrl'>[] = []

    const areas = Object.values(SEATING_AREAS).filter(
      (a) => filter === 'all' || a.id === filter
    )
    for (const a of areas) {
      for (let n = 1; n <= a.max; n++) {
        list.push({
          area: a.id,
          areaLabel: a.label,
          unit: a.unit,
          num: n,
          url: `${cleanBase}/menu?area=${a.id}&table=${n}`,
        })
      }
    }

    Promise.all(
      list.map(async (item) => {
        const qrDataUrl = await QRCode.toDataURL(item.url, {
          width: 260,
          margin: 1,
          color: { dark: '#0B2D5B', light: '#FFFFFF' },
        })
        return { ...item, qrDataUrl }
      })
    ).then((built) => {
      if (!cancelled) setCards(built)
    })

    return () => {
      cancelled = true
    }
  }, [baseUrl, filter])

  return (
    <section>
      {/* Controls (hidden when printing) */}
      <div className="mb-6 space-y-4 rounded-xl border border-navy/15 bg-ivory p-4 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 flex-1 min-w-[240px]">
            <label className="block text-xs font-semibold uppercase tracking-wider text-navy">
              QR Target Base URL
            </label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full rounded-md border border-navy/25 bg-cream px-3 py-2 text-sm"
            />
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 rounded-md bg-navy px-5 py-2.5 text-sm font-semibold text-gold shadow-sm hover:brightness-110"
          >
            <Printer size={16} />
            Print / Save PDF ({cards.length} Cards)
          </button>
        </div>

        {/* Guest Wi-Fi Credentials */}
        <div className="grid gap-3 border-t border-navy/10 pt-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-navy">
              Club Wi-Fi Name (SSID)
            </label>
            <input
              value={wifiName}
              onChange={(e) => setWifiName(e.target.value)}
              placeholder="e.g. RNGC-Guest"
              className="mt-1 w-full rounded-md border border-navy/25 bg-cream px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-navy">
              Club Wi-Fi Password
            </label>
            <input
              value={wifiPassword}
              onChange={(e) => setWifiPassword(e.target.value)}
              placeholder="Enter guest Wi-Fi password"
              className="mt-1 w-full rounded-md border border-navy/25 bg-cream px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'clubhouse', 'poolside', 'cafe'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                  filter === f
                    ? 'border-gold bg-gold text-navy'
                    : 'border-navy/25 bg-cream text-ink'
                }`}
              >
                {f === 'all' ? 'All Areas (42)' : SEATING_AREAS[f].label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-navy cursor-pointer">
            <input
              type="checkbox"
              checked={showWifi}
              onChange={(e) => setShowWifi(e.target.checked)}
              className="h-4 w-4 accent-navy"
            />
            Show Wi-Fi credentials on cards
          </label>
        </div>
      </div>

      {/* Printable Table Tent Grid */}
      <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3 print:grid-cols-2 print:gap-4">
        {cards.map((c) => (
          <div
            key={`${c.area}-${c.num}`}
            className="break-inside-avoid rounded-xl border-2 border-navy bg-white p-5 text-center shadow-sm"
          >
            <div className="flex items-center justify-center gap-2 border-b border-gold/40 pb-3">
              <RngcLogo className="h-9 w-9 shrink-0" />
              <div className="text-left">
                <p className="font-display text-base font-bold leading-tight text-navy">
                  Royal Nairobi Golf Club
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gold">
                  #KaribuRoyal
                </p>
              </div>
            </div>

            <div className="my-3">
              <span className="inline-block rounded-md bg-navy px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-gold">
                {c.areaLabel} • {c.unit} #{c.num}
              </span>
            </div>

            <img
              src={c.qrDataUrl}
              alt={`QR code for ${c.areaLabel} ${c.num}`}
              className="mx-auto h-44 w-44 rounded-lg border border-navy/10 p-1"
            />

            <p className="mt-3 text-xs font-semibold text-navy">
              Scan to Order &amp; Pay at Your Table
            </p>
            <p className="mt-0.5 text-[10px] text-ink/65">
              M-Pesa • Member Account
            </p>

            {showWifi && (wifiName.trim() || wifiPassword.trim()) && (
              <div className="mt-3 rounded-md border border-navy/20 bg-cream/70 px-3 py-2 text-left">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-navy">
                  <Wifi size={12} className="text-gold shrink-0" />
                  <span>Complimentary Club Wi-Fi</span>
                </div>
                <div className="mt-1 space-y-0.5 text-[11px] text-ink">
                  {wifiName.trim() && (
                    <p>
                      <span className="text-ink/65">Network:</span>{' '}
                      <span className="font-semibold text-navy">{wifiName.trim()}</span>
                    </p>
                  )}
                  {wifiPassword.trim() && (
                    <p>
                      <span className="text-ink/65">Password:</span>{' '}
                      <span className="font-mono font-bold text-navy">{wifiPassword.trim()}</span>
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
