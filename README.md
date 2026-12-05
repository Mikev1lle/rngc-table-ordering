# Royal Nairobi Golf Club — Smart QR Table Ordering & Kitchen Dispatch

A mobile-first **Next.js (App Router)**, **Supabase Realtime**, and **Paystack (KES)** web application built to replace static PDF menus with instant QR-code table ordering, live kitchen dispatch, and real-time menu stock control.

## Live Demo
- **Diner Menu (Clubhouse Table 6):** https://rngc-table-ordering.vercel.app/menu?table=6
- **Diner Menu (Poolside #3):** https://rngc-table-ordering.vercel.app/menu?area=poolside&table=3
- **Diner Menu (Café Side #2):** https://rngc-table-ordering.vercel.app/menu?area=cafe&table=2
- **Staff / Kitchen Dispatch Console:** https://rngc-table-ordering.vercel.app/staff
- **Demo Member Login:** Member `#1682` | Name `Andrew` | PIN `1234`

## Screenshots
<img width="1917" height="1032" alt="Screenshot 2026-12-06 000825" src="https://github.com/user-attachments/assets/096054ef-c55b-4bb5-984a-4037c2370575" />
<img width="1917" height="1027" alt="Screenshot 2026-12-06 000619" src="https://github.com/user-attachments/assets/282f1a7a-9941-4adc-995b-ad473448af5b" />
<img width="828" height="1792" alt="image" src="https://github.com/user-attachments/assets/85c1db4c-c812-44a1-a83b-76679af377fe" />
<img width="828" height="1792" alt="image" src="https://github.com/user-attachments/assets/29ed675b-ccb4-428b-93e6-19104f2f1d49" />

## Key Features & Engineering Highlights
- **Multi-Area QR Routing:** Reads `?area=` and `?table=` URL parameters for Clubhouse (`#1–20`), Poolside (`#1–12`), and Café Side (`#1–10`) seating.
- **Complete 159-Item À La Carte Menu & Deals:** Searchable, categorized catalog with spice/side customization and curated group packages.
- **Zero-Cost AI Table Concierge (`lib/concierge.ts`):** Parses natural-language group budgets (e.g., *"4 guys, chicken, bites and juices under KES 3,000"*) and answers dietary/allergen questions strictly from live in-stock menu items.
- **Real-Time Kitchen & Stock Sync (Supabase Realtime):** Paid orders stream via WebSockets (`postgres_changes`) to `/staff` with an audio chime, while staff can toggle items `In Stock` / `Sold Out` in real time across all active diner phones.
- **Row Level Security & RPC Member Verification:** `members` table has zero public `SELECT` policies; verification runs inside a `SECURITY DEFINER` Postgres function (`verify_member`) that never exposes PINs.
- **Graceful Demo Fallback:** Runs out of the box on `lib/seed.json` and `localStorage` when environment keys are absent.

## Tech Stack
- **Frontend:** Next.js 14 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons
- **Database & Realtime:** Supabase (PostgreSQL, Row Level Security, Realtime WebSockets)
- **Payments:** Paystack Checkout (KES M-Pesa & Card) + `/api/paystack/verify`
- **Hosting:** Vercel

## Production Security Roadmap
Before full live clubhouse rollout:
- Restrict `orders` `SELECT`/`UPDATE` RLS policies and `/staff` to authenticated staff accounts.
- Hash member PINs using `pgcrypto` (`crypt`) and add rate-limiting on `verify_member`.
- Recalculate cart totals server-side and add Paystack `x-paystack-signature` HMAC SHA-512 webhooks.
