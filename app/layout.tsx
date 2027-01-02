import './globals.css'
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'Royal Nairobi Golf Club | À La Carte Table Ordering',
  description: '#KaribuRoyal, #TheRealHomeOfGolf. Scan, order and pay from your table.',
}

export const viewport: Viewport = { themeColor: '#0B2D5B' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="w-full max-w-full overflow-x-clip">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="w-full max-w-full overflow-x-clip bg-cream font-body text-ink antialiased">
        {children}
      </body>
    </html>
  )
}
