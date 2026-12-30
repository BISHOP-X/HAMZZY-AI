import { auth } from './auth'

const clientId = '33403071475-l6peslc6p4kvvh5lq0gugltnntmsv94j.apps.googleusercontent.com'
type GoogleIdentity = {
  initialize(config: {
    client_id: string
    nonce: string
    auto_select: boolean
    callback: (result: {credential: string}) => void
  }): void
  renderButton(element: HTMLElement, options: Record<string,string|number>): void
  disableAutoSelect(): void
}
function identity() {
  return (window as Window & {google?: {accounts?: {id: GoogleIdentity}}}).google?.accounts?.id
}

export function forgetSelection() {
  // Sign-out must also work on return visits where Google's script hasn't loaded.
  try { identity()?.disableAutoSelect() } catch { /* Supabase owns the session. */ }
}

export function loadGoogle(target: HTMLElement, run: (action: () => Promise<void>) => void) {
  const script = document.createElement('script')
  script.async = true
  script.src = 'https://accounts.google.com/gsi/client'
  const fallback = () => { target.textContent = 'Google sign-in is unavailable. Try email or reload the page.' }
  const timer = setTimeout(fallback,12000)
  script.onerror = () => { clearTimeout(timer); fallback() }
  script.onload = async () => {
    clearTimeout(timer)
    const id = identity()
    if (!id || !window.crypto?.subtle) return fallback()
    try {
      // Google receives the digest. Supabase checks it against the original nonce.
      const nonce = crypto.randomUUID()
      const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(nonce))
      const digest = Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
      id.initialize({
        client_id:clientId, nonce:digest, auto_select:false,
        callback: ({credential}) => run(async () => {
          const {data,error} = await auth.signInWithIdToken({provider:'google',token:credential,nonce})
          if (error) throw error
          if (!data.session) throw new Error('No Google session')
        })
      })
      // Google fixes the iframe width at render time. Refit it after orientation changes.
      let rendered = 0
      let pending: number | undefined
      const fit = () => {
        const width = Math.min(400, target.clientWidth)
        if (!width || (width === rendered && target.childElementCount)) return
        try {
          target.replaceChildren()
          id.renderButton(target,{
            type:'standard', text:'continue_with', size:'large', theme:'outline', width
          })
          rendered = width
        } catch { fallback() }
      }
      fit()
      new ResizeObserver(() => {
        window.clearTimeout(pending)
        pending = window.setTimeout(fit,120)
      }).observe(target)
    } catch { fallback() }
  }
  document.head.append(script)
}
