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
const google = get<HTMLButtonElement>('#google')
const submit = get<HTMLButtonElement>('button[type="submit"]')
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
  password.enterKeyHint = signin ? 'go' : 'next'
  submit.textContent = signin ? 'Sign in and continue' : 'Sign up and continue'
  document.title = (signin ? 'Sign in' : 'Join the class') + ' | Hamzzy AI Academy'
  changeStep(false,focus)
}

// This preview never authenticates a buyer or grants course access.
function previewOrder(usingGoogle: boolean) {
  clearSecrets()
  email.value = ''
  get('.preview-status').textContent = usingGoogle
    ? 'Google sign-in isn’t connected yet. You’re viewing a sample order.'
    : 'This is a sample order. No account details were saved.'
  document.title = 'Checkout preview | Hamzzy AI Academy'
  changeStep(true)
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
  if (firstInvalid) firstInvalid.focus()
  else previewOrder(false)
}
google.onclick = () => previewOrder(true)
get('#edit-account').onclick = () => showAccount()
window.addEventListener('hashchange',() => showAccount())
window.addEventListener('pagehide',() => {
  email.value = ''
  clearSecrets()
})
showAccount(false)
google.disabled = submit.disabled = false
