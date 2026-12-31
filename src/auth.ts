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

export async function isAdministrator() {
  const {data,error}=await backend.rpc('academy_is_admin')
  return !error && data===true
}

export async function readReport(filters:{section:string,period:string,search_term:string,category:string,page_no:number},signal:AbortSignal) {
  const {data,error}=await backend.rpc('academy_report',filters).abortSignal(signal)
  if(error) throw error
  return data
}
