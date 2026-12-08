import './globals.css'
import { Plus_Jakarta_Sans } from 'next/font/google'
import type { Metadata, Viewport } from 'next'

const display = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
})
const body = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
})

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
