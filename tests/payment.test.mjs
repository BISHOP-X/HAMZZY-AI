import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { checkout, webhook } from '../server/payment.js'

const config={open:true,business:'42',token:'fixture',secret:randomUUID(),key:'fixture',invite:'https://t.me/+test_fixture_only',contact:'08010000000'}
const student=randomUUID()
const bank={bankName:'Demo Bank',accountName:'Alex Smith',accountNumber:'0123456789'}
const card={status:'success',payment_id:'PFI|fixture',payment_link:'https://pocketfi.ng/checkout/PFI|fixture'}
const auth=async()=>({id:student,email:'alex@example.org'})
const body={first:'wrong',last:'wrong',phone:'wrong',student:'wrong',amount:1,email:'wrong'}
function fixture() {
  let order={student},receipt
  const db={
    receipt:async()=>receipt,
    find:async()=>({...order}),
    byNumber:async number=>number===order.bank_number?order:undefined,
    claim:async(_,method)=>{
      if (order[method+'_started']) return
      order[method+'_started']=true
      return {...order}
    },
    check:async()=>true,
    save:async(_,fields)=>({...Object.assign(order,fields)}),
    record:async row=>{
      if (receipt && receipt.reference===row.reference) assert.deepEqual(receipt,row)
      receipt=row
      return receipt
    }
  }
  const call=async(action,post,opts=config,who=auth)=>{
    const res=await checkout(new Request('https://example.org/api/checkout?status=success',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,action})}),opts,db,who,
      post || (async()=>{throw Error('Unexpected payment request')}))
    return {status:res.status,...await res.json()}
  }
  const event={account_number:bank.accountNumber,customer:{businessId:42},transaction:{reference:'transfer-1'},order:{amount:'30000.00',settlement_amount:29800}}
  const notify=async(change={},secret=config.secret)=>{
    const bytes=JSON.stringify({...event,...change},null,2)
    const sig=createHmac('sha512',secret).update(bytes).digest('hex')
    return webhook(new Request('https://example.org/api/webhook',{method:'POST',body:bytes,headers:{pocketfi_signature:sig}}),config,db)
  }
  return {call,notify,order,db}
}

test('no session, disabled or missing private invite cannot start payment',async()=>{
  const {call}=fixture()
  assert.equal((await call('bank',null,config,async()=>null)).status,401)
  for (const change of [{invite:''},{invite:'https://t.me/public_fixture_only'},{secret:''},{open:false}]) {
    assert.equal((await call('card',null,{...config,...change})).state,'closed')
  }
  const unpaid=await call('status')
  assert.equal(unpaid.invite,undefined)
  assert.equal(unpaid.classNote,undefined)
})
test('parallel requests claim one permanent account and reuse it',async()=>{
  const {call,notify,db}=fixture()
  let count=0
  const create=async(_,path,request)=>{
    count++
    assert.equal(path,'virtual-accounts/create')
    assert.deepEqual(request,{first_name:'alex',last_name:'User',phone:config.contact,email:'alex@example.org',businessId:'42',bank:'paga'})
    return {status:true,businessId:42,banks:[bank]}
  }
  const responses=await Promise.all([call('bank',create),call('bank',create)])
  assert.equal(count,1)
  assert.ok(responses.some(r=>r.bank?.number===bank.accountNumber))
  assert.equal((await call('bank')).bank.number,bank.accountNumber)
  assert.equal((await notify({},'wrong')).status,401)
  assert.equal((await notify({customer:{businessId:'99'}})).status,403)
  assert.equal((await notify({account_number:'0123456799'})).status,503)
  for (const change of [{status:'failed'},{event:'reversed'},{currency:'USD'},{order:{amount:'30000.001'}},{transaction:{reference:'x',status:'reversed'}}]) {
    await notify(change)
    assert.equal((await call('status')).invite,undefined)
  }
  assert.equal((await notify()).status,200)
  assert.equal((await notify()).status,200)
  assert.equal((await db.receipt()).student,student)
  const paid=await call('card')
  assert.equal(paid.invite,config.invite)
  assert.match(paid.classNote,/private Telegram class/)
  const waiting=await call('status',null,{...config,invite:'',advance:true})
  assert.equal(waiting.invite,undefined)
  assert.match(waiting.classNote,/private Telegram class/)
  assert.equal((await call('status',null,{...config,open:false})).invite,config.invite)
})
test('wrong amount is recorded for review without unlocking',async()=>{
  for(const amount of ['29999.99','30001']) {
    const {call,notify,order}=fixture()
    order.bank_number=bank.accountNumber
    await notify({order:{amount}})
    assert.deepEqual(await call('status'),{status:200,state:'review'})
  }
})
test('card uses saved ID and server price regardless of callback parameters',async()=>{
  const {call}=fixture()
  const start=await call('card',async(_,route,data)=>{
    assert.equal(route,'checkout/request')
    assert.equal(data.amount,'30000')
    assert.equal(data.business_id,'42')
    assert.equal(data.email,'alex@example.org')
    assert.equal(data.first_name,'alex')
    assert.equal(data.last_name,'User')
    assert.equal(data.phone,config.contact)
    assert.equal(data.redirect_link,'https://hamzzyacademy.com/checkout/?return=card')
    return card
  })
  assert.equal(start.url,card.payment_link)
  const confirm=change=>call('status',async(_,route,data)=>{
    assert.equal(route,'checkout/confirm')
    assert.deepEqual(data,{payment_id:card.payment_id})
    return {payment_id:card.payment_id,amount:'30000.00',status:'success',...change}
  })
  for (const change of [{payment_id:'wrong'},{status:'pending'},{currency:'USD'},{business_id:'0'}])
    assert.equal((await confirm(change)).invite,undefined)
  assert.equal((await confirm({})).invite,config.invite)
  assert.equal((await call('status')).state,'paid')
})
test('unsafe redirects, ambiguous bank creation and wrong amounts fail closed',async()=>{
  const {call}=fixture()
  assert.equal((await call('card',async()=>({...card,payment_link:'https://example.org/'}))).status,503)
  assert.equal((await call('bank',async()=>{throw Error('timeout')})).status,503)
  assert.equal((await call('bank')).status,409)
  const retry=fixture()
  await retry.call('card',async()=>card)
  const under=await retry.call('status',async()=>({...card,amount:'1.00'}))
  assert.equal(under.state,'review')
  assert.equal(under.invite,undefined)
})
