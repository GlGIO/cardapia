import 'server-only'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/src/types/database'

/** Anon-key client for public SSR pages. No cookie handling, no session. */
export function createAnonClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  )
}
