'use client'
import { useEffect, useState } from 'react'
import { Calendar, Check, ChevronDown, CreditCard, LogOut, MapPin, Menu, Search, User, X } from 'lucide-react'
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
  phoneAuthenticated?: boolean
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
  phoneAuthenticated = false,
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
  const authenticated = Boolean(member || phoneAuthenticated)
  const currentArea = SEATING_AREAS[area]

  useEffect(() => {
    if (!menuOpen && !accountOpen) return
    const prevBody = document.body.style.overflow
    const prevHtml = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setAccountOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevBody
      document.documentElement.style.overflow = prevHtml
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen, accountOpen])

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
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          {/* Far Left: 3-line Seating & Location Drawer Button */}
          <button
            type="button"
            aria-label="Open seating and location menu"
            onClick={() => {
              setAccountOpen(false)
              setMenuOpen(true)
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ivory transition hover:bg-white/10"
          >
            <Menu size={22} />
          </button>

          {/* Center: Dual Pill Capsule (Clubhouse • Table 6 | Guest ▾) */}
          <div className="flex min-w-0 items-center rounded-full border border-gold/30 bg-navy-dark/90 p-0.5 shadow-inner">
            <HapticButton
              onClick={() => {
                setAccountOpen(false)
                setMenuOpen(true)
              }}
              className="flex min-w-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-ivory transition hover:bg-white/10 sm:px-3.5 sm:text-xs"
            >
              <MapPin size={12} className="shrink-0 text-gold" />
              <span className="truncate">
                {currentArea.label} &bull;{' '}
                {currentArea.unit === 'Table' ? `Table ${table}` : `#${table}`}
              </span>
            </HapticButton>

            <span className="h-4 w-px bg-gold/25" aria-hidden="true" />

            <HapticButton
              aria-expanded={accountOpen}
              onClick={() => {
                setMenuOpen(false)
                setAccountOpen((v) => !v)
              }}
              className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold transition sm:px-3.5 sm:text-xs ${
                member
                  ? 'bg-gold text-navy shadow-sm'
                  : 'bg-ivory text-navy shadow-sm'
              }`}
            >
              <span className="max-w-20 truncate">
                {member ? member.name.trim().split(/\s+/)[0] || 'Member' : 'Guest'}
              </span>
              <ChevronDown
                size={12}
                className={`transition-transform ${accountOpen ? 'rotate-180' : ''}`}
              />
            </HapticButton>
          </div>

          {/* Far Right: Search Icon */}
          <div className="flex h-9 w-9 shrink-0 items-center justify-end">
            {onSearchToggle && (
              <button
                type="button"
                aria-label="Search menu"
                onClick={() => {
                  setAccountOpen(false)
                  setMenuOpen(false)
                  onSearchToggle()
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full text-ivory transition hover:bg-white/10 hover:text-gold"
              >
                <Search size={20} />
              </button>
            )}
          </div>
        </div>

        {member && (
          <p className="bg-navy-dark px-4 py-1 text-center text-xs text-gold">
            Member #{member.member_no} ({member.name}) &bull; Card ending {member.card_last4}
          </p>
        )}
      </header>

      {/* Account / Guest-Member Switcher Sheet with Backdrop Blur & Scroll Lock */}
      {accountOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overscroll-contain bg-[#071F40]/25 px-4 pt-[calc(4.25rem+env(safe-area-inset-top))] backdrop-blur-[2px]"
          onClick={() => setAccountOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs overflow-hidden rounded-2xl border border-gold/40 bg-[#FAF9F6] text-ink shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-navy/10 bg-[#0B2D5B] px-4 py-3 text-ivory">
              <div className="flex items-center gap-2">
                <RngcLogo className="h-7 w-7 shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider text-gold">
                  Ordering Mode
                </span>
              </div>
              <button
                type="button"
                aria-label="Close account menu"
                onClick={() => setAccountOpen(false)}
                className="rounded-full p-1 text-ivory/80 hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2 bg-[#FAF9F6] p-3">
              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false)
                  onGuest?.()
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                  !member
                    ? 'border-navy bg-ivory font-semibold text-navy shadow-sm'
                    : 'border-navy/15 bg-ivory text-ink/80 hover:border-gold'
                }`}
              >
                <span className="flex items-center gap-2.5 text-sm">
                  <User size={16} className="text-navy" />
                  <span>
                    <span className="block font-semibold text-navy">Guest (M-Pesa)</span>
                    <span className="block text-[11px] text-ink/65">Pay directly from your phone</span>
                  </span>
                </span>
                {!member && <Check size={16} className="text-navy" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false)
                  onMember?.()
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                  member
                    ? 'border-navy bg-ivory font-semibold text-navy shadow-sm'
                    : 'border-navy/15 bg-ivory text-ink/80 hover:border-gold'
                }`}
              >
                <span className="flex items-center gap-2.5 text-sm">
                  <CreditCard size={16} className="text-navy" />
                  <span>
                    <span className="block font-semibold text-navy">
                      {member ? `Member #${member.member_no}` : 'Member Card Login'}
                    </span>
                    <span className="block text-[11px] text-ink/65">
                      {member ? `${member.name} •••• ${member.card_last4}` : 'Charge to your RNGC account'}
                    </span>
                  </span>
                </span>
                {member && <Check size={16} className="text-navy" />}
              </button>

              {authenticated && onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    onLogout()
                    setAccountOpen(false)
                  }}
                  className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-300 bg-red-50 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <LogOut size={13} />
                  Log out
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Slide-out Seating & Location Drawer (3-line button or location pill) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex overscroll-contain bg-[#071F40]/55 backdrop-blur-sm"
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
              {authenticated && onLogout && (
                <div className="border-t border-navy/10 pt-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/70">
                    Signed In As
                  </p>
                  <p className="mt-1 text-sm font-bold text-navy">
                    {member
                      ? `${member.name} (Member #${member.member_no})`
                      : guestName || 'Verified phone'}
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
