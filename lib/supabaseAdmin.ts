import { createClient } from '@supabase/supabase-js'

export function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceOrAnon =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !serviceOrAnon) return null
  return createClient(url, serviceOrAnon, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
