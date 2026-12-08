'use client'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, MapPin, Menu, Search, X } from 'lucide-react'
import RngcLogo from './RngcLogo'
import HapticButton from './HapticButton'
import { SEATING_AREAS } from '@/lib/data'
import type { AreaId } from '@/lib/data'

export type Member = { member_no: string; name: string; card_last4: string }
type P = {
  area?: AreaId
  setArea?: (a: AreaId) => void
  table?: number
  setTable?: (n: number) => void
  member?: Member | null
  onMember?: () => void
  onGuest?: () => void
  onSearchToggle?: () => void
  staff?: boolean
}

export default function TopBar({
  area = 'clubhouse',
  setArea,
  table = 6,
  setTable,
  member,
  onMember,
  onGuest,
  onSearchToggle,
  staff,
}: P) {
  const [locOpen, setLocOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const locRef = useRef<HTMLDivElement>(null)
  const currentArea = SEATING_AREAS[area]
  const shortArea = area === 'poolside' ? 'PS' : 'CB'

  useEffect(() => {
    if (!locOpen) return
    const onDown = (e: MouseEvent) => {
      if (locRef.current && !locRef.current.contains(e.target as Node)) {
        setLocOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [locOpen])

  if (staff) {
    return (
      <header className="sticky top-0 z-40 border-b border-gold/40 bg-navy text-ivory shadow-md">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <RngcLogo className="h-10 w-10 shrink-0" />
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold leading-none text-gold">
              Royal Nairobi Golf Club
            </h1>
            <p className="mt-0.5 text-xs text-ivory/80">Kitchen &amp; Bar Dispatch Console</p>
          </div>
        </div>
      </header>
    )
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-gold/30 bg-navy text-ivory shadow-md">
        <div className="mx-auto grid max-w-5xl grid-cols-3 items-center px-4 py-2.5">
          {/* Far Left: 3-line Menu button */}
          <div className="flex items-center justify-start">
            <button
              type="button"
              aria-label="Open club menu & table info"
              onClick={() => setMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-ivory transition hover:bg-white/10"
            >
              <Menu size={22} />
            </button>
          </div>

          {/* Center: CB Table 6 / PS Table 6 Pill (matches reference pill) */}
          <div ref={locRef} className="relative flex justify-center">
            {setArea && setTable && (
              <>
                <button
                  type="button"
                  onClick={() => setLocOpen((v) => !v)}
                  aria-expanded={locOpen}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-ivory px-3.5 py-1.5 text-xs font-bold text-navy shadow-sm transition hover:brightness-95"
                >
                  <MapPin size={14} className="shrink-0 text-navy" />
                  <span>
                    {shortArea} Table {table}
                  </span>
                  <ChevronDown
                    size={14}
                    className={`shrink-0 text-navy/80 transition ${locOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {locOpen && (
                  <div className="absolute top-full mt-2 w-72 rounded-2xl border border-gold/40 bg-ivory p-4 text-ink shadow-2xl">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                      Seating Area
                    </p>
                    <div className="mt-2 flex rounded-full bg-navy/10 p-1">
                      {Object.values(SEATING_AREAS).map((a) => {
                        const active = a.id === area
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setArea(a.id)}
                            className={`flex-1 rounded-full py-1.5 text-xs transition ${
                              active
                                ? 'bg-white font-semibold text-navy shadow-sm'
                                : 'font-medium text-ink/70 hover:text-navy'
                            }`}
                          >
                            {a.label}
                          </button>
                        )
                      })}
                    </div>

                    <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                      Select Table Number
                    </p>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {Array.from({ length: currentArea.max }, (_, i) => i + 1).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setTable(n)
                            setLocOpen(false)
                          }}
                          className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                            table === n
                              ? 'bg-navy text-gold shadow-sm'
                              : 'bg-cream text-navy hover:bg-gold/25'
                          }`}
                        >
                          #{n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Far Right: Search Icon */}
          <div className="flex items-center justify-end">
            {onSearchToggle && (
              <button
                type="button"
                aria-label="Search menu"
                onClick={onSearchToggle}
                className="flex h-9 w-9 items-center justify-center rounded-full text-ivory transition hover:bg-white/10 hover:text-gold"
              >
                <Search size={20} />
              </button>
            )}
          </div>
        </div>

        {member && (
          <p className="bg-navy-dark px-4 py-1 text-center text-xs text-gold">
            Member #{member.member_no} ({member.name}) • Card linked ending {member.card_last4}
          </p>
        )}
      </header>

      {/* Slide-out Club Menu Drawer (3-line button) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/50"
          onClick={() => setMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-80 max-w-[85vw] flex-col overflow-y-auto bg-cream text-ink shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gold/40 bg-navy px-5 py-4 text-ivory">
              <div className="flex items-center gap-2.5">
                <RngcLogo className="h-9 w-9 shrink-0" />
                <div>
                  <p className="font-display text-base font-bold leading-tight text-gold">
                    Royal Nairobi Golf Club
                  </p>
                  <p className="text-[11px] text-ivory/80">#KaribuRoyal</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
                className="rounded-full p-1 text-ivory/80 hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 space-y-6 p-5">
              {/* Guest vs Member Switcher */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                  Dining As
                </p>
                <div className="mt-2 flex items-center rounded-full bg-navy/10 p-1">
                  <HapticButton
                    onClick={() => {
                      onGuest?.()
                      setMenuOpen(false)
                    }}
                    className={`flex-1 rounded-full py-2 text-center text-xs transition ${
                      !member
                        ? 'bg-white font-semibold text-navy shadow-sm'
                        : 'font-medium text-ink/75 hover:text-navy'
                    }`}
                  >
                    Guest
                  </HapticButton>
                  <HapticButton
                    onClick={() => {
                      setMenuOpen(false)
                      onMember?.()
                    }}
                    className={`flex-1 rounded-full py-2 text-center text-xs transition ${
                      member
                        ? 'bg-white font-semibold text-navy shadow-sm'
                        : 'font-medium text-ink/75 hover:text-navy'
                    }`}
                  >
                    Member
                  </HapticButton>
                </div>
                {member && (
                  <p className="mt-2 text-xs font-medium text-navy">
                    Signed in as <strong>{member.name}</strong> (#{member.member_no})
                  </p>
                )}
              </div>

              {/* Table Info & Location Switcher */}
              {setArea && setTable && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                    Your Table &amp; Location
                  </p>
                  <p className="mt-1 text-sm font-bold text-navy">
                    {currentArea.label} &bull;{' '}
                    {currentArea.unit === 'Table' ? `Table ${table}` : `#${table}`}
                  </p>

                  <div className="mt-3 flex rounded-full bg-navy/10 p-1">
                    {Object.values(SEATING_AREAS).map((a) => {
                      const active = a.id === area
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setArea(a.id)}
                          className={`flex-1 rounded-full py-1.5 text-xs transition ${
                            active
                              ? 'bg-white font-semibold text-navy shadow-sm'
                              : 'font-medium text-ink/70 hover:text-navy'
                          }`}
                        >
                          {a.label}
                        </button>
                      )
                    })}
                  </div>

                  <div className="mt-3 grid grid-cols-5 gap-1.5">
                    {Array.from({ length: currentArea.max }, (_, i) => i + 1).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setTable(n)
                          setMenuOpen(false)
                        }}
                        className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                          table === n
                            ? 'bg-navy text-gold shadow-sm'
                            : 'bg-ivory text-navy hover:bg-gold/25'
                        }`}
                      >
                        #{n}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
