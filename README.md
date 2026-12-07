# Royal Nairobi Golf Club: QR table ordering

Next.js (App Router) + Tailwind + Lucide + Supabase Realtime + Paystack (M-Pesa and Card, KES).

## Run it now (no keys needed)
    npm install
    npm run dev
Open http://localhost:3000/menu?table=6 and, in a second tab, http://localhost:3000/staff.
Without keys the app uses built-in demo data, simulates the payment, and syncs orders between tabs in the same browser.
Demo member: number 1682, name Andrew, PIN 1234.

## 1. Supabase
1. Create a project at supabase.com.
2. SQL Editor > New query > paste supabase/schema.sql > Run. This creates the tables, seed data, the member check function and turns on Realtime for orders.
3. Project Settings > API: copy the Project URL and the anon public key into .env.local as NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.

## 2. Paystack (test mode)
1. Create a Paystack account, enable Kenya (KES) and M-Pesa, and stay in Test Mode.
2. Settings > API Keys: copy the test public key to NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY and the test secret key to PAYSTACK_SECRET_KEY.
3. Copy .env.example to .env.local and restart npm run dev.

## 3. Deploy to Vercel
1. Push this folder to GitHub, then Add New Project on vercel.com and import it.
2. Add the four variables from .env.example under Settings > Environment Variables.
3. Deploy. Generate one QR code per table that points to https://YOUR-APP.vercel.app/menu?table=N.

## Before going live
Lock down the orders policies and /staff behind staff sign-in, move member PINs to hashed values, and switch Paystack to live keys.
