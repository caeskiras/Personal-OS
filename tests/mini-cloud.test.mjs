import test from 'node:test'
import assert from 'node:assert/strict'
import { identity, handler } from '../supabase/functions/pos-sync/index.mjs'
import { cloudStore, importLocal } from '../mini/sync.mjs'

const keys = await crypto.subtle.generateKey('Ed25519', false, ['sign','verify'])
async function launch(id, age = 0, bot = '9253320779') {
  const date = Math.floor(Date.now()/1000) - age
  const user = JSON.stringify({ id, first_name: 'Тест + &' })
  const msg = bot + ':WebAppData\nauth_date=' + date + '\nuser=' + user
  const signature = await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(msg))
  return new URLSearchParams({ user, hash: 'ignored', auth_date: date, signature: Buffer.from(signature).toString('base64url') }).toString()
}

test('launch verification binds the user, bot, signature and date', async () => {
  const data = await launch(101)
  assert.equal(await identity(data, keys.publicKey), '101')
  await assert.rejects(identity(data))
  for (const bad of [data.replace('101','102'), data+'&user=102', await launch(101,3605),
    await launch(101,-60), await launch(101,0,'1234'), await launch(-1)]) {
    await assert.rejects(identity(bad, keys.publicKey))
  }
})

test('cross-account requests only query the signed account', async () => {
  const queries = []
  const serve = handler((sql, ...args) => { queries.push(args); return [] }, keys.publicKey)
  const read = initData => serve(new Request('https://example.test', {
    method: 'POST', headers: { origin: 'https://caeskiras.github.io', 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'read', account: '111', telegram_id: 111, initData }),
  }))
  assert.equal((await read('')).status, 401)
  assert.equal((await read(await launch(222))).status, 200)
  assert.deepEqual(queries, [['222']])
})

test('writes queue by revision and conflicts never replace confirmed data', async () => {
  let db = { account: '11', revision: 0, workspace: { list: [] } }
  const store = cloudStore(async (_, { revision, workspace }) => {
    if (revision !== db.revision) throw Object.assign(Error(), { status: 409 })
    return db = { account: '11', revision: revision + 1, workspace }
  }, db, () => {})
  const add = name => store.transact(true, data => data.list.push(name))
  await Promise.all([add('one'),add('two')])
  assert.equal(db.revision,2)
  db.revision++
  await assert.rejects(add('stale'), { status: 409 })
  assert.deepEqual(await store.transact(false, data => data.list), ['one','two'])
})

test('device import preserves cloud records and remaps ownership once', () => {
  const local = { created:'t', tasks:[{id:1,user_id:'local'},{id:2,user_id:'local'}] }
  const cloud = { tasks:[{id:1,user_id:'tg-11', title:'keep'}] }
  for (let i=0;i<2;i++) importLocal(cloud,local,'tg-11')
  assert.equal(cloud.tasks.length,2)
  assert.equal(cloud.tasks[0].title,'keep')
  assert.equal(cloud.tasks[1].user_id,'tg-11')
  assert.equal(local.tasks[1].user_id,'local')
})
