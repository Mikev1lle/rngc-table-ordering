import './globals.css'
import { Cormorant_Garamond, Figtree } from 'next/font/google'
import type { Metadata, Viewport } from 'next'

const display = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-display',
})
const body = Figtree({ subsets: ['latin'], variable: '--font-body' })

export const metadata: Metadata = {
  title: 'Royal Nairobi Golf Club | À La Carte Table Ordering',
  description: '#KaribuRoyal • #TheRealHomeOfGolf — Scan, order and pay from your table.',
}

export const viewport: Viewport = { themeColor: '#0B2D5B' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} bg-cream font-body text-ink antialiased`}>
        {children}
      </body>
    </html>
  )
}
