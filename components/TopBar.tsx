'use client'
import { Flag, MapPin } from 'lucide-react'
import RngcLogo from './RngcLogo'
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
  const t = 'rounded px-3 py-1 text-xs font-medium tracking-wide transition'
  const on = 'bg-gold text-navy font-semibold shadow-sm'
  const currentArea = SEATING_AREAS[area]

  return (
    <header className="sticky top-0 z-40 bg-navy text-ivory shadow-md border-b border-gold/40">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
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

        {!staff && setArea && (
          <label className="flex items-center gap-1.5 rounded-md border border-gold/60 bg-navy-dark/40 px-2.5 py-1 text-xs font-medium">
            <MapPin size={13} className="text-gold" />
            <select
              aria-label="Seating area"
              value={area}
              onChange={(e) => setArea(e.target.value as AreaId)}
              className="bg-transparent font-semibold outline-none cursor-pointer"
            >
              {Object.values(SEATING_AREAS).map((a) => (
                <option key={a.id} value={a.id} className="text-ink">
                  {a.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {!staff && setTable && (
          <label className="flex items-center gap-1.5 rounded-md border border-gold/60 bg-navy-dark/40 px-2.5 py-1 text-xs font-medium">
            <Flag size={13} className="text-gold" />
            {currentArea.unit}
            <select
              aria-label="Seat or table number"
              value={table}
              onChange={(e) => setTable(Number(e.target.value))}
              className="bg-transparent font-semibold outline-none cursor-pointer"
            >
              {Array.from({ length: currentArea.max }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n} className="text-ink">
                  #{n}
                </option>
              ))}
            </select>
          </label>
        )}

        {!staff && (
          <div className="flex rounded-md border border-gold/30 bg-navy-dark/60 p-0.5">
            <button onClick={onGuest} className={`${t} ${!member ? on : 'text-ivory/80'}`}>
              Guest
            </button>
            <button onClick={onMember} className={`${t} ${member ? on : 'text-ivory/80'}`}>
              Member
            </button>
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
