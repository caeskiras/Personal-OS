import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSlot, commands, reply, reminder, botHandler, sendReply } from '../supabase/functions/pos-bot/index.mjs'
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
  assert.equal(body.reply_markup.inline_keyboard.flat().length,11)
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

test('booking links use valid Moscow dates and require a second confirmation in the app',()=>{
  assert.equal(parseSlot('/link 30.02.2027 15:00 30'),null)
  assert.equal(parseSlot('/link 07.11.2027 15:00 45').starts,'2027-11-07T12:00:00.000Z')
  const key='12345678-4321-4444-8040-123456789012'
  for (const prefix of ['book_', 'task_']) {
    const data=reply({...update,message:{...message,text:'/start '+prefix+key}})
    assert.equal(data.name,'invite')
    assert.ok(data.message.reply_markup.inline_keyboard[0][0].web_app.url.endsWith('?view='+prefix+key))
  }
})
test('completed tasks and inactive alarms stay private, habits honor weekdays and skip completed days',()=>{
  const now=Date.parse('2026-12-13T23:00:00Z')
  const task={id:'abc',title:'private',notify_at:new Date(now+60000).toISOString()}
  const habit={id:'h',name:'private',schedule:'custom',schedule_days:[1,3],notify_zone:'Europe/Moscow',notify_time:'10:00'}
  const result=reminders({tasks:[task,{...task,id:'def',status:'done'}],habits:[habit],
    habit_completions:[{habit_id:'h',date:'2026-12-14'}]},now,'Europe/Moscow')
  assert.deepEqual(result.map(r=>r.id),['task:abc','habit:daily-12','habit:daily-18'])
  assert.deepEqual(result[1].rule.skip,['2026-12-14'])
  assert.deepEqual(result[1].rule.days,[1,3])
  assert.ok(!JSON.stringify(result).includes('private'))
  for(const item of result)assert.ok(reminder({meeting_id:item.id,telegram_id:'123'}).reply_markup)
})

test('habit digests are automatic and independent of task alerts',()=>{
  const now=Date.parse('2026-12-14T06:00:00Z')
  const workspace={habits:[{id:'one'},{id:'two'}],habit_completions:[{habit_id:'one',date:'2026-12-14'}],
    tasks:[{id:'three',notify_at:new Date(now+7200000).toISOString()}]}
  const get=opts=>reminders({...workspace,reminder_settings:opts},now,'Asia/Tokyo')
  const daily=get({tasks:false})
  assert.deepEqual(daily.map(r=>r.rule.time),['12:00','18:00'])
  assert.deepEqual(daily[0].rule.skip,[])
  assert.equal(daily[1].rule.zone,'Asia/Tokyo')
  assert.deepEqual(get({habits:false}).map(r=>r.id),['task:three'])
  assert.deepEqual(get({habits:false,tasks:false}),[])
  workspace.habit_completions.push({habit_id:'two',date:'2026-12-14'})
  assert.deepEqual(get({})[2].rule.skip,['2026-12-14'])
  workspace.habits=[]
  assert.equal(get({}).length,1)
})

test('booking confirmations and task invitations open the correct item for each participant',()=>{
  const key='12345678-4321-4444-8040-123456789012'
  for (const [type,target] of [['invite','task'],['accepted','task'],['booked','book'],['confirmed','book']]) {
    const row={meeting_id:'event:'+type+':'+key,telegram_id:'100'}
    const msg=reminder(row)
    assert.equal(msg.chat_id,'100')
    assert.ok(msg.reply_markup.inline_keyboard[0][0].web_app.url.endsWith('?view='+target+'_'+key))
  }
})
