export function remote(initData, endpoint) {
  return async (action, fields = {}) => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
        signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData, action, ...fields }),
      })
      if (!response.ok) throw Object.assign(Error('sync'), { status: response.status })
      const data = await response.json()
      if (!Number.isSafeInteger(data.revision) || !/^\d+$/.test(data.account)) throw Error('sync')
      return data
    } finally { clearTimeout(timeout) }
  }
}

// Serialize writes, use optimistic concurrency between devices, and commit only
// after acknowledgement. A failed request never overwrites a newer remote revision.
export function cloudStore(call, snapshot, notify) {
  let { revision, workspace } = snapshot
  let queue = Promise.resolve()
  let blocked
  let pending = 0
  function transact(write, operation) {
    if (write) pending++
    const next = queue.then(async () => {
      if (write && blocked) throw blocked
      const copy = structuredClone(workspace)
      const result = operation(copy)
      if (write) {
        notify('saving')
        try {
          const saved = await call('save', { revision, workspace: copy })
          if (saved.revision !== revision + 1 || saved.account !== snapshot.account) throw Error()
          workspace = copy
          revision = saved.revision
          notify('saved')
        } catch (error) {
          blocked = error
          notify(error.status || 'failed')
          throw error
        }
      }
      return result
    })
    queue = next.catch(() => {}).finally(() => { if (write) pending-- })
    return next
  }
  async function check() {
    if (blocked || pending) return
    const base = revision
    try {
      const current = await call('check')
      if (!pending && base === revision && current.revision !== base) notify('changed')
    } catch (e) { if (e.status === 401) notify(401) }
  }
  return { transact, check }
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
