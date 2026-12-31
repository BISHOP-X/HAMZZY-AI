import { auth, isAdministrator } from './auth'
import { startCheckout } from './payment'
import { loadGoogle, forgetSelection } from './google'

function get<T extends HTMLElement = HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector)
  if (!el) throw new Error('Missing element ' + selector)
  return el
}

const account = get('#account')
const review = get('#review')
const form = get<HTMLFormElement>('#account form')
const email = get<HTMLInputElement>('#email')
const password = get<HTMLInputElement>('#password')
const confirmPassword = get<HTMLInputElement>('#confirm')
const google = get('#google-button')
const authError = get('#auth-error')
const orderError = get('#order-error')
const signOut = get<HTMLButtonElement>('#sign-out')
let signedIn = false
let googleSession = false
let googleLoaded = false
let busy = false
const submit = get<HTMLButtonElement>('#account button[type="submit"]')
const fields = [email, password, confirmPassword]
const toggles = form.querySelectorAll<HTMLButtonElement>('button[aria-controls]')

function showPassword(button: HTMLButtonElement, visible: boolean) {
  const input = get<HTMLInputElement>('#' + button.getAttribute('aria-controls'))
  input.type = visible ? 'text' : 'password'
  button.textContent = visible ? 'Hide' : 'Show'
  button.setAttribute('aria-label',button.textContent + (input === password ? ' password' : ' confirmed password'))
}
toggles.forEach(button => {
  button.onclick = () => showPassword(button,button.textContent === 'Show')
})

function errorFor(field: HTMLInputElement) {
  if (!field.value) {
    if (field === email) return 'Enter your email.'
    return field === password ? 'Enter a password.' : 'Type your password again.'
  }
  if (field === email) {
    const [local, domain] = email.value.split('@')
    if (!email.validity.valid || !domain?.includes('.') || local.startsWith('.') ||
      local.endsWith('.') || local.includes('..')) return 'Enter an email like you@example.com.'
  }
  if (field === password && !confirmPassword.disabled && field.value.length < 6) return 'Use at least 6 characters.'
  if (field === confirmPassword && field.value !== password.value) return 'The passwords don’t match.'
  return ''
}

function setError(input: HTMLInputElement, message: string) {
  get('#' + input.id + '-error').textContent = message
  if (message) input.setAttribute('aria-invalid', 'true')
  else input.removeAttribute('aria-invalid')
}
fields.forEach(input => {
  input.oninput = () => {
    setError(input,'')
    if (input === password) setError(confirmPassword,'')
  }
})

function clearSecrets() {
  password.value = confirmPassword.value = ''
  toggles.forEach(button => showPassword(button,false))
  fields.forEach(field => setError(field,''))
}
function changeStep(order: boolean, focus = true) {
  account.hidden = order
  review.hidden = !order
  if (focus) {
    get(order ? '#order-title' : '#account-title').focus({preventScroll:true})
    window.scrollTo({top:0,behavior:'instant'})
  }
}
function showAccount(focus = true) {
  clearSecrets()
  const signin = location.hash === '#signin'
  get('#account-title span:first-child').hidden = signin
  get('#account-title span:last-child').hidden = !signin
  get('.switch span').textContent = signin ? 'New here?' : 'Already have an account?'
  const link = get<HTMLAnchorElement>('.switch a')
  link.href = signin ? '#signup' : '#signin'
  link.textContent = signin ? 'Create an account' : 'Sign in'
  get('#confirmation').hidden = confirmPassword.disabled = signin
  password.autocomplete = signin ? 'current-password' : 'new-password'
  password.placeholder = signin ? '' : 'At least 6 characters'
  password.enterKeyHint = signin ? 'go' : 'next'
  submit.textContent = signin ? 'Sign in and continue' : 'Sign up and continue'
  document.title = (signin ? 'Sign in' : 'Join the class') + ' | Hamzzy AI Academy'
  authError.textContent = ''
  changeStep(false,focus)
  if (!googleLoaded) {
    googleLoaded = true
    loadGoogle(google,action => void authenticate(action,true))
  }
}

function explain(error: unknown, googleAttempt: boolean) {
  const {code,status} = (error ?? {}) as {code?:string,status?:number}
  if (status === 429) return 'Too many attempts. Please wait a minute and try again.'
  if (!navigator.onLine || status === 0) return 'Check your connection and try again.'
  switch (code) {
    case 'user_already_exists':
    case 'email_exists': return 'This email is already registered. Choose Sign in above.'
    case 'email_address_invalid':
    case 'validation_failed': return 'Check the email address and try again.'
    case 'weak_password': return 'Try a stronger password with at least 6 characters.'
    case 'invalid_credentials': return 'Check your email and password, or continue with Google.'
    default: return googleAttempt ? 'Google sign-in failed. Please try again or use email.' : 'Couldn’t sign you in. Please try again.'
  }
}

async function authenticate(action: () => Promise<void>, googleAttempt=false) {
  if (busy || signedIn) return
  submit.disabled = busy = true
  google.inert = true
  google.setAttribute('aria-busy','true')
  authError.textContent = ''
  const label = submit.textContent
  submit.textContent = 'One moment…'
  try {
    await action()
  } catch (error) {
    authError.textContent = explain(error,googleAttempt)
    authError.scrollIntoView({block:'nearest'})
  } finally {
    submit.disabled = busy = false
    google.inert = false
    google.removeAttribute('aria-busy')
    if (submit.textContent === 'One moment…') submit.textContent = label
  }
}

form.onsubmit = event => {
  event.preventDefault()
  let firstInvalid: HTMLInputElement | undefined
  for (const field of fields) {
    if (field.disabled) continue
    const error = errorFor(field)
    setError(field,error)
    if (error && !firstInvalid) firstInvalid = field
  }
  if (firstInvalid) return firstInvalid.focus()
  void authenticate(async () => {
    const credentials = {email:email.value.trim(),password:password.value}
    const {data,error} = confirmPassword.disabled
      ? await auth.signInWithPassword(credentials)
      : await auth.signUp(credentials)
    if (error) throw error
    if (!data.session) throw new Error('No session')
  })
}

signOut.onclick = async () => {
  signOut.disabled = true
  orderError.textContent = ''
  try {
    if (googleSession) forgetSelection()
    const {error} = await auth.signOut({scope:'local'})
    if (error) throw error
  } catch {
    orderError.textContent = 'Couldn’t sign out. Check your connection and try again.'
  } finally {
    signOut.disabled = false
  }
}

let stopCheckout: (()=>void) | undefined
let activeStudent = ''
let permissionCheck = 0
auth.onAuthStateChange((event, session) => {
  const check = ++permissionCheck
  const initial = event === 'INITIAL_SESSION'
  googleSession = session?.user.app_metadata.provider === 'google'
  if (session) {
    if (session.user.id !== activeStudent) {
      get('#admin-link').hidden=true
      stopCheckout?.()
      activeStudent = session.user.id
      stopCheckout = startCheckout(session.user)
    }
    get('#identity').textContent = session.user.email ?? 'Student'
    if (!signedIn) {
      // Remove the Google iframe before hiding its parent. The resize observer
      // renders a fresh button when the account form becomes visible again.
      google.replaceChildren()
      clearSecrets()
      email.value = ''
      orderError.textContent = ''
      document.title = 'Checkout | Hamzzy AI Academy'
      changeStep(true,!initial)
    }
    signedIn = true
    setTimeout(async()=>{
      const allowed=await isAdministrator().catch(()=>false)
      if (check===permissionCheck) get('#admin-link').hidden=!allowed
    },0)
  } else if (initial || event === 'SIGNED_OUT') {
    get('#admin-link').hidden=true
    stopCheckout?.()
    stopCheckout = undefined
    activeStudent = ''
    signedIn = false
    get('#identity').textContent = ''
    if (!initial) history.replaceState(null,'','#signin')
    showAccount(!initial)
    submit.disabled = false
  }
})
window.addEventListener('hashchange',() => { if (!signedIn) showAccount() })
window.addEventListener('pagehide',() => {
  stopCheckout?.()
  get('#admin-link').hidden=true
  get('#identity').textContent=''
  email.value = ''
  clearSecrets()
})
window.addEventListener('pageshow',event=>{ if (event.persisted) location.reload() })
