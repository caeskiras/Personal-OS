// Optional integration test. Install @electric-sql/pglite@0.6.3 in a temporary
// folder and set NODE_PATH to its node_modules. Uses no external services.
const { PGlite } = require('@electric-sql/pglite')
const { readFileSync } = require('node:fs')
const { test } = require('node:test')
const assert = require('node:assert/strict')

test('a lost Telegram response cannot turn a reminder into a countdown', async t => {
  const { botHandler } = await import('../supabase/functions/pos-bot/index.mjs')
  const pg = new PGlite()
  t.after(() => pg.close())
  await pg.exec('create role anon; create role authenticated;')
  for (const migration of ['workspaces','security','bot','collaboration','inbox']) {
    await pg.exec(readFileSync('supabase/mini/' + migration + '.sql','utf8'))
  }
  const sql = { begin: fn => pg.transaction(tx => fn(async (chunks,...args) => {
    const query = chunks.reduce((s,part,i) => s + (i ? '$'+i : '') + part, '')
    return (await tx.query(query,args)).rows
  })) }
  const token = '9253320779:local-test'
  const version = require('node:crypto').createHash('sha256').update('config-2:'+token).digest('hex')
  await pg.query("update personal_os_mini.bot_state set status='ready',version=$1",[version])
  const calls = []
  const bot = botHandler(sql,token,async (method,message) => {
    calls.push(message.text)
    if (message.chat_id === '10') throw Error('timeout after delivery')
    return true
  })
  const tick = async () => {
    const [{ nonce }] = (await pg.query('insert into personal_os_mini.ticks default values returning nonce')).rows
    const response = await bot(new Request('https://example.test',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({tick:nonce})}))
    assert.equal(response.status,204)
  }
  for (const id of ['slot:test','meeting1','task:test']) {
    await pg.query("insert into personal_os_mini.reminders(telegram_id,meeting_id,due,starts) values (10,$1,now(),now()+interval '15 minutes')",[id])
  }
  await tick()
  for (let i=0;i<2;i++) {
    await pg.exec("update personal_os_mini.reminders set starts=starts-interval '1 minute', lease_until=now()-interval '1 minute'")
    await tick()
  }
  assert.equal(calls.length,3)
  assert.equal(calls.filter(s=>s.includes('15 мин')).length,2)
  assert.equal(calls.filter(s=>s.includes('задаче')).length,1)
  await pg.exec("insert into personal_os_mini.reminders(telegram_id,meeting_id,due,starts) values (20,'task:test',now(),now()+interval '1 hour')")
  await tick()
  await tick()
  assert.equal(calls.length,4)
  assert.equal((await pg.query('select sent from personal_os_mini.reminders where telegram_id=20')).rows[0].sent,true)
})
