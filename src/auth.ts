import { createClient } from '@supabase/supabase-js'
import { projectUrl, publishableKey } from './project.js'

const backend = createClient(
  projectUrl,
  publishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    }
  }
)

export const auth = backend.auth
