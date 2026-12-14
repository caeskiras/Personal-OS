export function remote(initData, endpoint) {
  let session = Array.from(crypto.getRandomValues(new Uint8Array(32)),
    byte => byte.toString(16).padStart(2, '0')).join('')
  let deadline = Infinity
  const call = async (action, fields = {}) => {
    if (!session || Date.now() >= deadline) throw Object.assign(Error('Expired'), { status: 401 })
    const started = Date.now()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
        signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, session, action,
          zone: ['login','save'].includes(action) ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
          initData: action === 'login' ? initData : undefined }),
      })
      if (!response.ok) throw Object.assign(Error('sync'), { status: response.status })
      const data = await response.json()
      if (!Number.isSafeInteger(data.revision) || !/^\d+$/.test(data.account)) throw Error('sync')
      if (action !== 'logout') {
        if (!Number.isInteger(data.remaining) || data.remaining < 1 || data.remaining > 3600) throw Error('sync')
        deadline = Math.min(deadline, started + data.remaining * 1000)
      }
      initData = null
      return data
    } finally { clearTimeout(timeout) }
  }
  call.close = () => { session = null; initData = null }
  call.remaining = () => Math.max(0, deadline - Date.now())
  return call
}

// Serialize writes, use optimistic concurrency between devices, and commit only
// after acknowledgement. A failed request never overwrites a newer remote revision.
export function cloudStore(call, snapshot, notify) {
  let { revision, workspace } = snapshot
  const account = snapshot.account
  const expire = () => {
    if (blocked?.status === 401) return
    clearTimeout(timer)
    call.close?.()
    workspace = null
    blocked = Object.assign(Error('Session expired'), { status: 401 })
    notify(401)
  }
  let queue = Promise.resolve()
  let blocked
  let pending = 0
  const timer = call.remaining ? setTimeout(expire, call.remaining()) : null
  function transact(write, operation) {
    if (write) pending++
    const next = queue.then(async () => {
      if (call.remaining?.() === 0) expire()
      if (blocked && (write || blocked.status === 401)) throw blocked
      const copy = structuredClone(workspace)
      const result = operation(copy)
      if (write) {
        notify('saving')
        try {
          const saved = await call('save', { revision, workspace: copy })
          if (blocked?.status === 401) throw blocked
          if (saved.revision !== revision + 1 || saved.account !== account) throw Error()
          workspace = copy
          revision = saved.revision
          notify('saved')
        } catch (error) {
          if (error.status === 401) expire()
          else {
            blocked = error
            notify(error.status || 'failed')
          }
          throw error
        }
      }
      return result
    })
    queue = next.catch(() => {}).finally(() => { if (write) pending-- })
    return next
  }
  async function check(resuming = false) {
    if (call.remaining?.() === 0) expire()
    if (blocked?.status === 401 || (pending && !resuming)) return false
    const base = revision
    try {
      const current = await call('check')
      if (current.account !== account) { expire(); return false }
      if (!blocked && !pending && base === revision && current.revision !== base) notify('changed')
      return blocked?.status !== 401
    } catch (e) {
      if (e.status === 401) expire()
      return false
    }
  }
  async function logout() {
    await queue
    try { await call('logout') }
    catch (e) { if (e.status !== 401) throw e }
    expire()
  }
  return { transact, check, logout, expire }
}

export function importLocal(target, source, userId, first = false) {
  if (target.imported?.includes(source.created)) return
  // Existing cloud records always win. Keep local IDs to preserve relationships.
  for (const [table, rows] of Object.entries(source)) {
    if (!Array.isArray(rows) || ['user_profiles', 'user_modules'].includes(table)) continue
    const existing = target[table] ??= []
    const ids = new Set(existing.map(r => r.id))
    for (const row of rows) {
      if (!row.id || ids.has(row.id)) continue
      existing.push('user_id' in row ? { ...row, user_id: userId } : { ...row })
    }
  }
  if (first) {
    target.created = source.created
    target.user_modules = source.user_modules.map(r => ({ ...r, user_id: userId }))
    target.user_profiles = source.user_profiles.map(r => ({ ...r, user_id: userId,
      username: r.username === 'На устройстве' ? 'Telegram' : r.username }))
  }
  target.imported = [...(target.imported || []), source.created]
}
