// The only credential accepted here is a fresh launch signed by Telegram for this bot.
const botId = '9253320779'
const origin = 'https://caeskiras.github.io'
const publicKey = 'e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d'
const bytes = new TextEncoder()
const key = crypto.subtle.importKey('raw', Uint8Array.from(publicKey.match(/../g), h => parseInt(h, 16)),
  'Ed25519', false, ['verify'])

export async function identity(raw, verificationKey = key) {
  if (!raw || typeof raw !== 'string' || raw.length > 16384) throw Error()
  const params = new URLSearchParams(raw)
  const seen = new Set()
  for (const [k,v] of params) {
    if (seen.has(k) || !/^[a-z0-9_]+$/.test(k) || /[\r\n]/.test(v)) throw Error()
    seen.add(k)
  }
  const age = Math.floor(Date.now()/1000) - Number(params.get('auth_date'))
  if (!Number.isInteger(age) || age < -30 || age > 3600) throw Error()
  const sig = params.get('signature').replace(/-/g,'+').replace(/_/g,'/')
  params.delete('hash')
  params.delete('signature')
  params.sort()
  const message = botId + ':WebAppData\n' + Array.from(params, ([k,v]) => k+'='+v).join('\n')
  const signature = Uint8Array.from(atob(sig), c => c.charCodeAt(0))
  if (!await crypto.subtle.verify('Ed25519', await verificationKey, signature, bytes.encode(message))) throw Error()
  const { id } = JSON.parse(params.get('user'))
  if (!Number.isSafeInteger(id) || id < 1) throw Error()
  return String(id)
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

export function handler(sql, verificationKey = key) {
  return async request => {
    const headers = { 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store',
      'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Max-Age': '600' }
    const fail = status => Response.json({ error: status }, { status, headers })
    if (request.headers.get('origin') !== origin) return fail(403)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== 'POST' || !request.headers.get('content-type')?.startsWith('application/json')) return fail(400)
    const limit = 3 * 1024 * 1024
    if (Number(request.headers.get('content-length')) > limit) return fail(413)
    let input, id
    try {
      const buf = await request.arrayBuffer()
      if (buf.byteLength > limit) return fail(413)
      input = JSON.parse(new TextDecoder().decode(buf))
      id = await identity(input.initData, verificationKey)
    } catch { return fail(401) }
    try {
      const result = await access(sql, id, input)
      if (result.error) return fail(result.error)
      return Response.json({ ...result, account: id }, { headers })
    } catch { return fail(503) }
  }
}

if (typeof Deno !== 'undefined') {
  const { default: postgres } = await import('npm:postgres@3.4.7')
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL'), {
    prepare: false, max: 1, idle_timeout: 15, connect_timeout: 8,
  })
  Deno.serve(handler(sql))
}
