import { createClient } from '@supabase/supabase-js'

// Public browser configuration for Hamzzy AI Academy only.
const backend = createClient(
  'https://ccwfguuwzdvnchyouvcu.supabase.co',
  'sb_publishable_Vwo8MhrDUGRj-xHR-a9NEA_s0n0O-Bn',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    }
  }
)

export const auth = backend.auth
