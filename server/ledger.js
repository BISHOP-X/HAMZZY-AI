import { projectUrl, publishableKey } from '../src/project.js'

// Validate against the Academy auth server. Never accept a student ID from a client.
export async function authenticate(request) {
  const authorization = request.headers.get('authorization')
  if (!/^Bearer [^\s]{20,8192}$/.test(authorization)) return null
  const response = await fetch(projectUrl + '/auth/v1/user', {
    headers: { apikey:publishableKey, authorization },
    redirect:'error', signal:AbortSignal.timeout(7500)
  })
  if (response.status >= 500) throw Error('Auth unavailable')
  if (!response.ok) return null
  const user = await response.json()
  return user.id && user.email && !user.is_anonymous ? user : null
}

export function ledger(key) {
  async function query(table, filters, method='GET', body) {
    if (!key) throw Error('Missing ledger credentials')
    const url = new URL(projectUrl + '/rest/v1/academy_' + table)
    url.search = new URLSearchParams(filters).toString()
    const response = await fetch(url, {
      method, redirect:'error', signal:AbortSignal.timeout(7500),
      headers:{
        apikey:publishableKey, 'x-academy-ledger':key, 'Content-Type':'application/json',
        Prefer:method === 'POST' ? 'resolution=ignore-duplicates,return=representation' : 'return=representation'
      },
      body:JSON.stringify(body)
    })
    if (!response.ok) throw Error('Ledger request failed')
    return (await response.json())[0]
  }
  const find = student=>query('orders',{student:'eq.'+student})
  const update = (student,fields,filters={})=>query('orders',{student:'eq.'+student,...filters},'PATCH',fields)
  return {
    find,
    async open(student) {
      const row = await query('orders',{},'POST',{student}) ?? await find(student)
      if (!row) throw Error('Order unavailable')
      return row
    },
    byNumber:number=>query('orders',{bank_number:'eq.'+number}),
    receipt:student=>query('receipts',{student:'eq.'+student,order:'admitted.desc',limit:1}),
    async record(receipt) {
      const row = await query('receipts',{},'POST',receipt) ??
        await query('receipts',{reference:'eq.'+receipt.reference})
      if (!row || row.student!==receipt.student || row.channel!==receipt.channel || row.kobo!==receipt.kobo)
        throw Error('Receipt conflict')
      return row
    },
    // Only one request can claim creation. Never issue a second permanent account after an ambiguous timeout.
    claim(student,channel) {
      const field = channel+'_started'
      return update(student,{[field]:new Date().toISOString()},
        {[field]:'is.null',[channel==='bank'?'bank_number':'card_id']:'is.null'})
    },
    save:update,
    check(student,id) {
      const cutoff = new Date(Date.now()-6000).toISOString()
      return update(student,{checked_at:new Date().toISOString()},
        {card_id:'eq.'+id,or:'(checked_at.is.null,checked_at.lt.'+cutoff+')'})
    }
  }
}
