import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#0B2D5B',
        'navy-dark': '#071F40',
        gold: '#C8A24B',
        'gold-text': '#8F6B1A',
        cream: '#FAF9F6',
        ivory: '#FFFFFF',
        ink: '#101C2E',
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'sans-serif'],
        body: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
