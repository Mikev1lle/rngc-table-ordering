'use client'
import { useEffect, useState } from 'react'
import { Calendar, LogOut, MapPin, Menu, Search, X } from 'lucide-react'
import RngcLogo from './RngcLogo'
import HapticButton from './HapticButton'
import { SEATING_AREAS } from '@/lib/data'
import type { AreaId } from '@/lib/data'

export type Member = { member_no: string; name: string; card_last4: string; phone?: string | null }
type P = {
  area?: AreaId
  setArea?: (a: AreaId) => void
  table?: number
  setTable?: (n: number) => void
  member?: Member | null
  guestName?: string
  onMember?: () => void
  onGuest?: () => void
  onLogout?: () => void
  onOpenReserve?: () => void
  onSearchToggle?: () => void
  staff?: boolean
  manager?: boolean
}

export default function TopBar({
  area = 'clubhouse',
  setArea,
  table = 6,
  setTable,
  member,
  guestName,
  onMember,
  onGuest,
  onLogout,
  onOpenReserve,
  onSearchToggle,
  staff,
  manager,
}: P) {
  const [menuOpen, setMenuOpen] = useState(false)
  const currentArea = SEATING_AREAS[area]

  useEffect(() => {
    if (!menuOpen) return
    const prevBody = document.body.style.overflow
    const prevHtml = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevBody
      document.documentElement.style.overflow = prevHtml
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  if (staff || manager) {
    return (
      <header className="sticky top-0 z-30 border-b border-gold/40 bg-[#0B2D5B] pt-[env(safe-area-inset-top)] text-ivory shadow-md">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <RngcLogo className="h-10 w-10 shrink-0" />
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold leading-none text-gold">
              Royal Nairobi Golf Club
            </h1>
            <p className="mt-0.5 text-xs text-ivory/80">
              {manager ? 'Manager Reports, Audit & RBAC Console' : 'Kitchen & Bar Dispatch Console'}
            </p>
          </div>
        </div>
      </header>
    )
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-gold/30 bg-[#0B2D5B] pt-[env(safe-area-inset-top)] text-ivory shadow-md">
        <div className="mx-auto grid max-w-5xl grid-cols-3 items-center px-4 py-2.5">
          {/* Far Left: 3-line Seating & Location Drawer Button */}
          <div className="flex items-center justify-start">
            <button
              type="button"
              aria-label="Open seating and location menu"
              onClick={() => setMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-ivory transition hover:bg-white/10"
            >
              <Menu size={22} />
            </button>
          </div>

          {/* Center: Guest | Member Bubble Toggle */}
          <div className="flex justify-center">
            <div className="flex items-center rounded-full border border-gold/25 bg-navy-dark/80 p-1">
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

      {/* Slide-out Seating & Location Drawer (3-line button) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/50 overscroll-contain"
          onClick={() => setMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-80 max-w-[85vw] flex-col overflow-y-auto overscroll-contain bg-[#FAF9F6] pb-[env(safe-area-inset-bottom)] text-ink shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gold/40 bg-[#0B2D5B] px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] text-ivory">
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

            <div className="flex-1 space-y-6 bg-[#FAF9F6] p-5">
              {/* Table Info & Location Switcher */}
              {setArea && setTable && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                    <MapPin size={13} className="text-gold-text" />
                    <span>Seating &amp; Location</span>
                  </div>
                  <p className="mt-1 text-base font-bold text-navy">
                    {currentArea.label} |{' '}
                    {currentArea.unit === 'Table' ? `Table ${table}` : `Lounger #${table}`}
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

                  <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                    Change {currentArea.unit} Number
                  </p>
                  <div className="mt-2 grid grid-cols-5 gap-1.5">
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

              {onOpenReserve && (
                <div className="border-t border-navy/10 pt-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                    Table Bookings
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenReserve()
                    }}
                    className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy py-2.5 text-xs font-bold text-gold shadow-sm hover:brightness-110"
                  >
                    <Calendar size={14} />
                    Reserve a Table
                  </button>
                </div>
              )}

              {/* Account Status + Log out */}
              {(member || guestName) && onLogout && (
                <div className="border-t border-navy/10 pt-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                    Signed In As
                  </p>
                  <p className="mt-1 text-sm font-bold text-navy">
                    {member
                      ? `${member.name} (Member #${member.member_no})`
                      : guestName}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onLogout()
                      setMenuOpen(false)
                    }}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <LogOut size={13} />
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
