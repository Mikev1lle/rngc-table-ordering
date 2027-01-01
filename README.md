# Royal Nairobi Golf Club — QR Table Ordering & Kitchen Dispatch

A full-stack, mobile-first QR table ordering and kitchen/bar dispatch system built for **Royal Nairobi Golf Club** (`#KaribuRoyal • #TheRealHomeOfGolf`).

- **Live Guest & Member Menu**: [https://rngc-table-ordering.netlify.app](https://rngc-table-ordering.netlify.app)
- **Live Staff & Kitchen Kanban**: [https://rngc-table-ordering.netlify.app/staff](https://rngc-table-ordering.netlify.app/staff)

---

## Key Features

### Guest & Member Ordering (`/`)
- **Clubhouse & Poolside Seating**: Supports **Clubhouse (Tables 1–20)** and **Poolside (Seats 1–12)** with dynamic time-of-day and holiday hero banners and a slide-out **Seating & Location** drawer.
- **Overhead Category Navigation**: Visual category strip across 159 official à la carte items, platters, and packages with dietary tags, allergen warnings, and Kenyan café customizations (Tea styles, Single/Double Espresso shots, Hot/Cold serve).
- **Member & Guest Checkout**:
  - **M-Pesa STK Push** (Safaricom Daraja / Paystack + demo simulation) with **1–6 way equal bill splitting** and per-share M-Pesa prompts.
  - **Automatic Member Account Billing** with Member Number & PIN verification (`#1682` / `Andrew` / PIN `1234` in demo mode).
  - Tipping (`10%`, `15%`, `20%`, `25%`, or custom KES) and quick waiter notes (`Extra cutlery`, `Extra tissue`, `Extra salt`, `No ice`).
- **Live Order Tracker & Floor Controls**:
  - Order status tracker refreshed from private server routes; staff order, call and reservation boards refresh every 5–8 seconds.
  - Floating **Call Waiter** button with iOS/Android haptic feedback and `✓ Assistance on the way` confirmation.
  - **Moved tables?** switcher that updates the live order's table on the kitchen board and alerts floor staff immediately.

### Staff & Kitchen Dispatch (`/staff`)
- **3-Column Live Kanban Board**: `New`, `Preparing`, and `Out for delivery` columns plus `Served` history, real-time KPIs (`Shift Revenue`, `M-Pesa Sales`, `Member Billing`, `Server Tips Pool`, `Service Rating`), and **Area** (`Clubhouse` / `Poolside`) + **Station** (`Kitchen` / `Bar`) filters.
- **Waiter Call & Table-Move Alerts**: Real-time yellow alert banner with one-tap **Attended** resolution.
- **Menu Stock Control**: Instant 86 / out-of-stock toggles synced across all guest devices.
- **Printable QR Table Tents**: Generates all 32 branded table cards with editable **Club Wi-Fi SSID & Password**.
- **Protected Access**: Password-locked staff view (default `RNGC1906`) with auto-lock on tab close and optional Manager SMS OTP reset via Africa's Talking.

---

## Screenshots

### Mobile Guest & Member Flow

| Menu & Category Strip | M-Pesa & Member Checkout | Live Order Tracker | Order Served & Rating |
| :---: | :---: | :---: | :---: |
| ![Guest & Member Menu](docs/screenshots/mobile-menu.jpg) | ![Checkout](docs/screenshots/mobile-checkout.jpg) | ![Live Tracker](docs/screenshots/mobile-tracker.jpg) | ![Served](docs/screenshots/mobile-served.jpg) |

### Staff & Kitchen Dispatch (`/staff`)

| Live Orders Kanban | Menu Stock (159 Items) | Printable QR Table Tents |
| :---: | :---: | :---: |
| ![Staff Kanban](docs/screenshots/staff-kanban.png) | ![Menu Stock](docs/screenshots/staff-menu-stock.png) | ![QR Codes](docs/screenshots/staff-qr-codes.png) |

---

## Tech Stack

- **Framework**: Next.js 15.5 (App Router), TypeScript, Tailwind CSS
- **Database & Realtime**: Supabase Postgres + Supabase Realtime
- **Payments & SMS**: Safaricom Daraja M-Pesa STK Push, Paystack, Africa's Talking SMS OTP
- **Hosting**: Netlify / Vercel

---

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000/?area=clubhouse&table=6](http://localhost:3000/?area=clubhouse&table=6) and [http://localhost:3000/staff](http://localhost:3000/staff).

Without Supabase environment variables, the app runs in **Demo Mode** using built-in menu data, simulated M-Pesa prompts, and `localStorage` sync:
- **Demo Member**: `#1682` · Name `Andrew` · PIN `1234`
- **Staff Password**: `RNGC1906` (development/demo only; production must set a unique password and 32+ character session secret)

With Supabase configured but no Daraja or Paystack keys, M-Pesa and Member Card checkouts run in pitch-demo simulation mode and enter staff dispatch as paid. Once real provider keys are configured, M-Pesa orders remain pending until trusted confirmation; Member Card billing requires a server-side debit integration.

---

## Production Setup (Supabase + Netlify / Vercel)

1. **Supabase**: Create a project, open **SQL Editor**, and run `supabase/schema.sql`.
2. **Environment Variables**: Copy `.env.example` and configure:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `STAFF_ADMIN_PASSWORD` & `STAFF_SESSION_SECRET`
   - Optional live payments/OTP: `DARAJA_*` or `PAYSTACK_SECRET_KEY`, `AFRICASTALKING_*`, `MANAGER_PHONE`
3. **Deploy**: Connect the repository to Netlify (`npm run build`, `.next`) or Vercel and add the environment variables above.
