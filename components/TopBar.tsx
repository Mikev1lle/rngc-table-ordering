'use client'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, MapPin } from 'lucide-react'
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
  staff,
}: P) {
  const [locOpen, setLocOpen] = useState(false)
  const locRef = useRef<HTMLDivElement>(null)
  const currentArea = SEATING_AREAS[area]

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

  return (
    <header className="sticky top-0 z-40 border-b border-gold/40 bg-navy text-ivory shadow-md">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3">
        <div className="mr-auto flex items-center gap-3">
          <RngcLogo className="h-11 w-11 shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-bold leading-none text-gold">
              Royal Nairobi Golf Club
            </h1>
            <p className="mt-0.5 text-xs text-ivory/80">
              {staff
                ? 'Kitchen & Bar Dispatch Console'
                : '#KaribuRoyal • #TheRealHomeOfGolf'}
            </p>
          </div>
        </div>

        {!staff && (
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Location Picker (MapPin + Area • Seat + Chevron) */}
            {setArea && setTable && (
              <div ref={locRef} className="relative">
                <button
                  type="button"
                  onClick={() => setLocOpen((v) => !v)}
                  aria-expanded={locOpen}
                  className="flex items-center gap-1.5 rounded-full border border-gold/40 bg-navy-dark/70 px-3.5 py-1.5 text-xs transition hover:border-gold"
                >
                  <MapPin size={14} className="shrink-0 text-gold" />
                  <span className="font-semibold text-ivory">{currentArea.label}</span>
                  <span className="text-ivory/50">•</span>
                  <span className="font-semibold text-gold">
                    {currentArea.unit === 'Table' ? `Table ${table}` : `#${table}`}
                  </span>
                  <ChevronDown
                    size={14}
                    className={`shrink-0 text-ivory/80 transition ${locOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {locOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-gold/40 bg-ivory p-4 text-ink shadow-2xl">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                      Seating Area
                    </p>
                    {/* Delivery/Pickup bubble style for Clubhouse vs Poolside */}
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
                      Select {currentArea.unit} Number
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
              </div>
            )}

            {/* Delivery/Pickup Bubble Toggle for Guest vs Member */}
            <div className="flex items-center rounded-full border border-gold/25 bg-navy-dark/75 p-1">
              <HapticButton
                onClick={onGuest}
                className={`rounded-full px-4 py-1 text-xs transition ${
                  !member
                    ? 'bg-ivory font-semibold text-navy shadow-sm'
                    : 'font-medium text-ivory/80 hover:text-ivory'
                }`}
              >
                Guest
              </HapticButton>
              <HapticButton
                onClick={onMember}
                className={`rounded-full px-4 py-1 text-xs transition ${
                  member
                    ? 'bg-ivory font-semibold text-navy shadow-sm'
                    : 'font-medium text-ivory/80 hover:text-ivory'
                }`}
              >
                Member
              </HapticButton>
            </div>
          </div>
        )}
      </div>

      {member && !staff && (
        <p className="bg-navy-dark px-4 py-1 text-center text-xs text-gold">
          Member #{member.member_no} ({member.name}) • Card linked ending {member.card_last4}
        </p>
      )}
    </header>
  )
}
