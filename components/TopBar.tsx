'use client'
import { useEffect, useRef, useState } from 'react'
import { Calendar, ChevronDown, LogOut, MapPin, Menu, Search, UserRound, X } from 'lucide-react'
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
  authenticated?: boolean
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
  authenticated = Boolean(member),
  onMember,
  onGuest,
  onLogout,
  onOpenReserve,
  onSearchToggle,
  staff,
  manager,
}: P) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const accountRef = useRef<HTMLDivElement>(null)
  const currentArea = SEATING_AREAS[area]
  const locationLabel = `${currentArea.label}, ${currentArea.unit === 'Table' ? `Table ${table}` : `#${table}`}`

  useEffect(() => {
    if (!accountOpen) return
    const closeOnOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountRef.current?.contains(event.target)) setAccountOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [accountOpen])

  if (staff || manager) {
    return (
      <header className="sticky top-0 z-40 border-b border-gold/40 bg-navy text-ivory shadow-md">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <RngcLogo className="h-10 w-10 shrink-0" />
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold leading-none text-gold">
              Royal Nairobi Golf Club
            </h1>
            <p className="mt-0.5 text-xs text-ivory/80">
              {manager ? 'Manager Reports & Access Console' : 'Kitchen &amp; Bar Dispatch Console'}
            </p>
          </div>
        </div>
      </header>
    )
  }

  return (
    <>
      <header className={`sticky top-0 w-full min-w-0 max-w-full overflow-x-clip ${accountOpen ? 'z-[60]' : 'z-40'} border-b border-gold/30 bg-navy text-ivory shadow-md`}>
        <div className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 px-2.5 py-2.5">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={() => setMenuOpen(true)}
            className="flex h-10 w-10 items-center justify-center justify-self-start rounded-full bg-white text-navy transition-[transform,opacity] hover:bg-cream active:scale-[.97] motion-reduce:transition-none"
          >
            <Menu size={20} aria-hidden="true" />
          </button>

          <div className="relative flex min-w-0 items-center justify-center gap-2" ref={accountRef}>
            <button
              type="button"
              aria-label={`Change seating location. Current location: ${locationLabel}`}
              onClick={() => { setAccountOpen(false); setMenuOpen(true) }}
              className="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-cream px-2.5 text-left text-navy transition-[transform,opacity] active:scale-[.97] motion-reduce:transition-none sm:px-3"
            >
              <MapPin size={16} className="shrink-0 text-gold-text" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words text-[10px] font-semibold leading-tight sm:whitespace-nowrap sm:text-sm">
                {currentArea.label}, {currentArea.unit === 'Table' ? `Table ${table}` : `#${table}`}
              </span>
            </button>
            <button
              type="button"
              aria-label={member ? `Member ${member.name}, account options` : 'Guest account options'}
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((open) => !open)}
              title={member?.name || 'Guest'}
              className="flex h-10 min-w-0 max-w-[112px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-2.5 text-navy transition-[transform,opacity] active:scale-[.97] motion-reduce:transition-none sm:max-w-[150px] sm:px-3"
            >
              <UserRound size={16} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 max-w-[54px] break-words text-[10px] font-semibold leading-[1.05] sm:max-w-[80px] sm:text-xs">{member?.name || 'Guest'}</span>
              <ChevronDown size={13} className={`shrink-0 transition-transform ${accountOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
              {accountOpen && (
                <div role="menu" aria-label="Account options" className="rngc-popover absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-navy/10 bg-cream p-2 text-navy shadow-xl">
                  <div className="border-b border-navy/10 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-navy/55">{member ? 'Member account' : 'Guest checkout'}</p>
                    <p className="mt-0.5 break-words text-sm font-semibold">{member ? `${member.name}, #${member.member_no}` : 'Guest'}</p>
                  </div>
                  {member ? (
                    <button type="button" role="menuitem" onClick={() => { setAccountOpen(false); onGuest?.() }} className="mt-1 flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-medium hover:bg-navy/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy">
                      Switch to Guest
                    </button>
                  ) : (
                    <button type="button" role="menuitem" onClick={() => { setAccountOpen(false); onMember?.() }} className="mt-1 flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-medium hover:bg-navy/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy">
                      Sign in as Member
                    </button>
                  )}
                  {authenticated && onLogout && (
                    <button type="button" role="menuitem" onClick={() => { setAccountOpen(false); onLogout() }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700">
                      <LogOut size={15} aria-hidden="true" />
                      Log out
                    </button>
                  )}
                </div>
              )}
          </div>

          <button
            type="button"
            aria-label="Search menu"
            onClick={onSearchToggle}
            className="flex h-10 w-10 items-center justify-center justify-self-end rounded-full bg-white text-navy transition-[transform,opacity] hover:bg-cream active:scale-[.97] motion-reduce:transition-none"
          >
            <Search size={19} aria-hidden="true" />
          </button>
        </div>

      </header>

      {accountOpen && (
        <div
          aria-hidden="true"
          onPointerDown={() => setAccountOpen(false)}
          className="fixed inset-0 z-50 bg-navy/20"
        />
      )}

      {/* Slide-out Seating & Location Drawer (3-line button) */}
      {menuOpen && (
        <div
          className="rngc-modal-backdrop fixed inset-0 z-50 flex bg-black/50"
          onClick={() => setMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="rngc-drawer-left absolute inset-y-0 left-0 flex h-full w-80 max-w-[85vw] min-w-0 flex-col overflow-x-hidden overflow-y-auto bg-cream text-ink shadow-2xl"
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
              {/* Table Info & Location Switcher */}
              {setArea && setTable && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                    <MapPin size={13} className="text-gold-text" />
                    <span>Seating &amp; Location</span>
                  </div>
                  <p className="mt-1 text-base font-bold text-navy">
                    {currentArea.label}, {currentArea.unit === 'Table' ? `Table ${table}` : `#${table}`}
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

            </div>
          </div>
        </div>
      )}
    </>
  )
}
