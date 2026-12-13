import test from 'node:test'
import assert from 'node:assert/strict'
import { commands, reply, reminder, botHandler, sendReply } from '../supabase/functions/pos-bot/index.mjs'
import { reminders } from '../supabase/functions/pos-sync/index.mjs'

const message = {from:{id:123},chat:{id:123,type:'private'}}
const update = {update_id:99,message:{...message,text:'/meeting'}}
test('private menu routes only to Personal OS and never echoes private text', () => {
  for (const {command} of commands) {
    const data = reply({ ...update, message:{ ...message, text:'/'+command+' personal' } })
    assert.equal(data.message.chat_id,123)
    assert.equal(data.name,command)
    assert.ok(!data.message.text.includes(' personal'))
    for (const btn of data.message.reply_markup.inline_keyboard.flat()) {
      assert.ok(btn.web_app.url.startsWith('https://caeskiras.github.io/Personal-OS/app/?view='))
    }
  }
  assert.equal(reply({...update,message:{...update.message,chat:{type:'group',id:123}}}),null)
  assert.equal(reply({...update,message:{...update.message,from:{id:456}}}),null)
  assert.equal(reply({...update,message:{...message,text:'private note'}}),null)
  assert.equal(reply(update).message.reply_markup.inline_keyboard[0][0].web_app.url.split('=')[1],'meeting')
})
test('start sends a GIF, keeping the same menu if Telegram only accepts a photo or text',async()=>{
  const action=reply({...update,message:{...message,text:'/start'}})
  const calls=[]
  const api=async(method,body)=>calls.push({method,body})
  await sendReply(api,action)
  assert.equal(calls.length,1)
  const [{method,body}]=calls
  assert.equal(method,'sendAnimation')
  assert.equal(body.animation,'https://caeskiras.github.io/Personal-OS/app/welcome.gif')
  assert.equal(body.caption,action.message.text)
  assert.equal(body.text,undefined)
  assert.equal(body.reply_markup.inline_keyboard[0][0].style,'primary')
  assert.equal(body.reply_markup.inline_keyboard.flat().length,9)
  await sendReply(async(m,b)=>{
    if(m==='sendAnimation') throw Object.assign(Error(),{code:400})
    return api(m,b)
  },action)
  assert.equal(calls[1].method,'sendPhoto')
  assert.equal(calls[1].body.photo,'https://caeskiras.github.io/Personal-OS/app/welcome.jpg')
  assert.deepEqual(calls[1].body.reply_markup,body.reply_markup)
  await sendReply(async(m,b)=>{
    if(m!=='sendMessage') throw Object.assign(Error(),{code:400})
    return api(m,b)
  },action)
  assert.deepEqual(calls[2],{method:'sendMessage',body:action.message})
  await sendReply(api,reply(update))
  assert.equal(calls[3].method,'sendMessage')
  await assert.rejects(sendReply(async()=>{throw Error('timeout')},action),/timeout/)
})
test('webhook requires Telegram authentication before processing a command',async()=>{
  const handler=botHandler(null,'dummy')
  const result=await handler(new Request('https://example.test',{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify(update)}))
  assert.equal(result.status,403)
})
test('only opt-in future meetings get alerts and guest data never enters the queue',()=>{
  const now=Date.now()
  const meeting={id:'m1',status:'confirmed',guest_name:'private name',guest_phone:'private phone',
    start_at:new Date(now+900000).toISOString()}
  const chosen={...meeting,notify_minutes:15}
  const schedule=reminders({meetings:[meeting,chosen,chosen,{...chosen,id:'2',status:'cancelled'},
    {...chosen,id:'3',start_at:new Date(now-1).toISOString()}]},now)
  assert.deepEqual(schedule,[{id:'m1',starts:meeting.start_at,due:new Date(now).toISOString()}])
  const row={...schedule[0],telegram_id:123}
  assert.equal(reminder(row,now).chat_id,123)
  assert.equal(reminder(row,now+900000),null)
  assert.equal(JSON.stringify(reminder(row,now)).includes('private'),false)
})
