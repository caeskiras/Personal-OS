// The only credential accepted here is a fresh launch signed by Telegram for this bot.
const botId = '9253320779'
const origin = 'https://caeskiras.github.io'
const publicKey = 'e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d'
const bytes = new TextEncoder()
const key = crypto.subtle.importKey('raw', Uint8Array.from(publicKey.match(/../g), h => parseInt(h, 16)),
  'Ed25519', false, ['verify'])

async function digest(value) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.encode(value)))
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('')
}

async function verifyLaunch(raw, verificationKey) {
  if (!raw || typeof raw !== 'string' || raw.length > 16384) throw Error()
  const params = new URLSearchParams(raw)
  const seen = new Set()
  for (const [k,v] of params) {
    if (seen.has(k) || !/^[a-z0-9_]+$/.test(k) || /[\r\n]/.test(v)) throw Error()
    seen.add(k)
  }
  const age = Math.floor(Date.now()/1000) - Number(params.get('auth_date'))
  if (!Number.isInteger(age) || age < -30 || age > 300) throw Error()
  const sig = params.get('signature').replace(/-/g,'+').replace(/_/g,'/')
  params.delete('hash')
  params.delete('signature')
  params.sort()
  const message = botId + ':WebAppData\n' + Array.from(params, ([k,v]) => k+'='+v).join('\n')
  const signature = Uint8Array.from(atob(sig), c => c.charCodeAt(0))
  if (!await crypto.subtle.verify('Ed25519', await verificationKey, signature, bytes.encode(message))) throw Error()
  const { id, username } = JSON.parse(params.get('user'))
  if (!Number.isSafeInteger(id) || id < 1) throw Error()
  const handle = typeof username==='string' && /^[a-z0-9_]{4,32}$/i.test(username) ? username.toLowerCase() : null
  return { id: String(id), handle, launch: await digest(message) }
}

export async function identity(raw, verificationKey = key) {
  return (await verifyLaunch(raw, verificationKey)).id
}

export async function access(sql, id, { action, revision, workspace }) {
  if (action === 'read') {
    const [row] = await sql`select revision, workspace from personal_os_mini.workspaces where telegram_id = ${id}`
    return row || { revision: 0, workspace: null }
  }
  if (action === 'check') {
    const [row] = await sql`select revision from personal_os_mini.workspaces where telegram_id = ${id}`
    return row || { revision: 0 }
  }
  if (action !== 'save' || !Number.isSafeInteger(revision) || revision < 0 ||
      !Array.isArray(workspace?.user_profiles) || !Array.isArray(workspace?.user_modules) ||
      typeof workspace?.created !== 'string') return { error: 400 }
  const [row] = revision === 0
    ? await sql`insert into personal_os_mini.workspaces (telegram_id,workspace)
        values (${id},${sql.json(workspace)}) on conflict do nothing returning revision`
    : await sql`update personal_os_mini.workspaces set workspace = ${sql.json(workspace)},
        revision = revision + 1, updated_at = now()
        where telegram_id = ${id} and revision = ${revision} returning revision`
  return row || { error: 409 }
}

// All database settings below are transaction-local, including on pooled connections.
export function reminders(workspace, now = Date.now()) {
  const schedule = new Map()
  for (const meeting of Array.isArray(workspace.meetings) ? workspace.meetings : []) {
    if (meeting?.status !== 'confirmed' || ![5,15,30,60].includes(meeting.notify_minutes) ||
        typeof meeting.id !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(meeting.id)) continue
    const starts = Date.parse(meeting.start_at)
    if (!Number.isFinite(starts) || starts <= now) continue
    schedule.set(meeting.id, { id: meeting.id, starts: new Date(starts).toISOString(),
      due: new Date(starts - meeting.notify_minutes * 60000).toISOString() })
  }
  const valid = row => typeof row?.id==='string' && /^[a-z0-9-]{1,80}$/i.test(row.id)
  for (const task of Array.isArray(workspace.tasks) ? workspace.tasks : []) {
    const due = Date.parse(task?.notify_at)
    if (!valid(task) || task.status==='done' || !Number.isFinite(due) || due<=now) continue
    schedule.set('task:'+task.id,{id:'task:'+task.id,due:new Date(due).toISOString(),starts:new Date(due+3600000).toISOString()})
  }
  const done = Array.isArray(workspace.habit_completions) ? workspace.habit_completions : []
  for (const habit of Array.isArray(workspace.habits) ? workspace.habits : []) {
    const time = habit?.notify_time, zone = habit?.notify_zone
    if (schedule.size>100) break
    if (!valid(habit) || typeof time!=='string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        typeof zone!=='string' || !/^[A-Za-z0-9_+/-]{1,64}$/.test(zone)) continue
    let today
    try { today = new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(now) } catch { continue }
    const days = [1,2,3,4,5,6,7].filter(n=>habit.schedule!=='custom' || habit.schedule_days?.includes?.(n))
    if (!days.length) continue
    const skip = done.filter(r=>r?.habit_id===habit.id && r.date===today).map(()=>today).slice(0,1)
    schedule.set('habit:'+habit.id,{id:'habit:'+habit.id,rule:{time,zone,days,skip}})
  }
  return [...schedule.values()]
}

async function syncReminders(db, id, schedule) {
  const rows = db.json(schedule)
  await db`delete from personal_os_mini.reminders where telegram_id=${id}
    and meeting_id not like 'slot:%' and meeting_id not like 'event:%'
    and meeting_id not in (select item->>'id' from jsonb_array_elements(${rows}::jsonb) item)`
  if (!schedule.length) return
  await db`insert into personal_os_mini.reminders as r (telegram_id,meeting_id,starts,due,repeat_rule)
    select ${id}::bigint,m.id,coalesce(m.starts,n.alarm+interval '1 hour'),coalesce(m.due,n.alarm),m.rule
      from jsonb_to_recordset(${rows}::jsonb) as m(id text,starts timestamptz,due timestamptz,rule jsonb)
      cross join lateral (select case when m.rule is not null then personal_os_mini.next_habit(m.rule,now()) end as alarm) n
    on conflict (telegram_id,meeting_id) do update set
      starts=excluded.starts, due=excluded.due, repeat_rule=excluded.repeat_rule, sent=false, attempts=0
    where r.starts <> excluded.starts or r.repeat_rule is distinct from excluded.repeat_rule
       or (not r.sent and r.attempts=0 and r.due <> excluded.due)`
}

export async function sharing(db, input) {
  const {op, key, handle, title, starts, minutes} = input
  if (key!=null && (typeof key!=='string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key))) return null
  if (op==='slot') {
    if (typeof starts!=='string' || !Number.isFinite(Date.parse(starts)) || ![15,30,45,60,90,120].includes(minutes)) return null
    const [row] = await db`select personal_os_mini.new_slot(${new Date(starts).toISOString()},${minutes}) as key`
    return row.key ? row : null
  }
  if (!['list','invite','accept','close','done','reopen'].includes(op)) return null
  if (op==='invite' && (typeof handle!=='string' || typeof title!=='string' || title.length>150 || handle.length>32)) return null
  const [row] = await db`select personal_os_mini.collaboration(${op},${db.json({key,handle,title})}::jsonb) as result`
  return row.result
}

export async function authorize(db, token, login, input) {
  await db`set local role pos_mini_runtime`
  await db`select set_config('pos.token', ${token}, true), set_config('pos.account', '', true)`
  if (login) {
    await db`select set_config('pos.account', ${login.id}, true)`
    await db`select pg_advisory_xact_lock(${login.id}::bigint)`
    await db`delete from personal_os_mini.sessions where created_at < now() - interval '1 hour'`
    const [quota] = await db`select count(*)::int as launches from personal_os_mini.sessions
      where telegram_id = ${login.id} and created_at >= now() - interval '1 minute'`
    if (quota.launches >= 10) return { error: 429 }
    // The launch digest is canonical, independent of unsigned fields or URL encoding.
    // A retry can reuse the same in-memory secret, never a second session.
    await db`insert into personal_os_mini.sessions (token_hash, launch_hash, telegram_id, handle)
      values (${token}, ${login.launch}, ${login.id}, ${login.handle ?? null}) on conflict do nothing`
  }
  const [session] = await db`update personal_os_mini.sessions
    set requests = case when minute = date_trunc('minute',now()) then requests + 1 else 1 end,
        minute = date_trunc('minute',now())
    where token_hash = ${token} and not revoked and created_at > now() - interval '1 hour'
    returning telegram_id::text as account, launch_hash, requests,
      floor(extract(epoch from (created_at + interval '1 hour' - now())))::int as remaining`
  if (!session || session.remaining < 1 || (login &&
    (login.id !== session.account || login.launch !== session.launch_hash))) return { error: 401 }
  const id = session.account
  await db`select set_config('pos.account', ${id}, true)`
  if (input.action === 'logout') {
    await db`update personal_os_mini.sessions set revoked=true where telegram_id=${id}`
    return { account: id, revision: 0 }
  }
  if (session.requests > 120) return { error: 429 }
  if (login) await db`select personal_os_mini.collaboration('register','{}'::jsonb)`
  if (input.action==='share') {
    const shared = await sharing(db,input)
    return shared ? { account:id, revision:0, remaining:session.remaining, shared } : {error:409}
  }
  if (input.action==='save') {
    await db`select pg_advisory_xact_lock(${id}::bigint)`
    if (Array.isArray(input.workspace?.meetings) && input.workspace.meetings.length) {
      const [row] = await db`select personal_os_mini.slot_conflict(${db.json({meetings:input.workspace.meetings})}::jsonb) as busy`
      if (row.busy) return {error:409}
    }
  }
  const schedule = input.action === 'save' && input.workspace ? reminders(input.workspace) : []
  if (schedule.length > 100) return { error: 422 }
  const result = await access(db, id, login ? { action: 'read' } : input)
  if (input.action === 'save' && !result.error) await syncReminders(db, id, schedule)
  let notifications
  if (login || input.action === 'read') {
    const [state] = await db`select status in ('ready','no_avatar') and last_tick > now() - interval '5 minutes' as ready from personal_os_mini.bot_state`
    notifications = !!state?.ready
  }
  return { ...result, account: id, remaining: session.remaining, notifications }
}

async function boundedJSON(request, limit) {
  const reader = request.body.getReader()
  let length = 0, text = ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  while (true) {
    const { done, value } = await reader.read()
    if (done) return JSON.parse(text + decoder.decode())
    length += value.byteLength
    if (length > limit) {
      await reader.cancel()
      throw Object.assign(Error(), { status: 413 })
    }
    text += decoder.decode(value, { stream: true })
  }
}

export function handler(sql, verificationKey = key) {
  let reset = 0, budget = 0
  return async request => {
    const headers = { 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store',
      'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Max-Age': '600' }
    const fail = status => Response.json({ error: status }, { status, headers })
    if (request.headers.get('origin') !== origin) return fail(403)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== 'POST' || request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return fail(400)
    // Best-effort backpressure per worker before parsing. Account quotas live in Postgres.
    if (Date.now() >= reset) { reset = Date.now() + 10000; budget = 300 }
    if (--budget < 0) return fail(429)
    const limit = 3 * 1024 * 1024
    if (Number(request.headers.get('content-length')) > limit) return fail(413)
    let input, login, token
    try {
      input = await boundedJSON(request, limit)
      if (typeof input.session !== 'string' || !/^[a-f0-9]{64}$/.test(input.session)) return fail(401)
      if (input.action === 'login') login = await verifyLaunch(input.initData, verificationKey)
      else if ('initData' in input || !['read','check','save','logout','share'].includes(input.action)) return fail(400)
      token = await digest(input.session)
    } catch (e) { return fail(e.status === 413 ? 413 : 401) }
    try {
      const result = await sql.begin(db => authorize(db, token, login, input))
      if (result.error) return fail(result.error)
      return Response.json(result, { headers })
    } catch {
      console.error('pos-sync: storage unavailable')
      return fail(503)
    }
  }
}

if (typeof Deno !== 'undefined') {
  const { default: postgres } = await import('npm:postgres@3.4.7')
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL'), {
    prepare: false, max: 1, idle_timeout: 15, connect_timeout: 8,
  })
  Deno.serve(handler(sql))
}
