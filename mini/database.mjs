// An isolated IndexedDB store for the static build. No network or server credentials.
export function openStore(name, initial) {
  const opening = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('os').put(initial, 'data')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
  return async (write, operation) => {
    const db = await opening
    return new Promise((resolve, reject) => {
      const tx = db.transaction('os', write ? 'readwrite' : 'readonly')
      const store = tx.objectStore('os')
      const req = store.get('data')
      let result
      req.onsuccess = () => {
        try {
          result = operation(req.result)
          if (write) store.put(req.result, 'data')
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error || new Error('Не удалось сохранить данные'))
    })
  }
}

// Implement the query subset used by lib/db so module editors remain shared.
export function query(table, transact) {
  const predicates = []
  const sorting = []
  let action = 'read', input, conflict, max, one
  const filter = row => predicates.every(test => test(row))
  const execute = data => {
    const rows = data[table] ??= []
    let matches = rows.filter(filter)
    if (action === 'delete') {
      data[table] = rows.filter(row => !filter(row))
      const ids = new Set(matches.map(row => row.id))
      const child = { tasks: ['subtasks', 'task_id'], habits: ['habit_completions', 'habit_id'],
        goals: ['goal_milestones', 'goal_id'], finance_categories: ['finance_budgets', 'category_id'] }[table]
      if (child) data[child[0]] = (data[child[0]] || []).filter(r => !ids.has(r[child[1]]))
      if (table === 'projects') for (const task of data.tasks || []) if (ids.has(task.project_id)) task.project_id = null
    } else if (action === 'update') {
      for (const row of matches) Object.assign(row, input)
    } else if (action === 'insert' || action === 'upsert') {
      matches = [input].flat().map(fields => {
        const previous = conflict && rows.find(row => conflict.every(k => row[k] === fields[k]))
        if (previous) return Object.assign(previous, fields)
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(),
          ...(table === 'meetings' && { status: 'confirmed' }), ...fields }
        rows.push(row)
        return row
      })
    }
    for (const { key, ascending } of sorting.reverse()) {
      matches.sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (ascending ? 1 : -1))
    }
    if (max != null) matches = matches.slice(0, max)
    if (table === 'workouts') matches = matches.map(row => ({ ...row,
      workout_types: data.workout_types?.find(type => type.id === row.type_id) }))
    if (one && (matches.length > 1 || (one === 'single' && !matches.length))) throw new Error('Запись не найдена')
    return one ? matches[0] ?? null : matches
  }
  return {
    select() { return this },
    eq(key, value) { predicates.push(row => row[key] === value); return this },
    in(key, values) { predicates.push(row => values.includes(row[key])); return this },
    order(key, { ascending = true } = {}) { sorting.push({ key, ascending }); return this },
    limit(n) { max = n; return this },
    single() { one = 'single'; return this },
    maybeSingle() { one = 'maybe'; return this },
    insert(fields) { action = 'insert'; input = fields; return this },
    update(fields) { action = 'update'; input = fields; return this },
    upsert(fields, { onConflict = 'id' } = {}) {
      action = 'upsert'; input = fields; conflict = onConflict.split(',').map(s => s.trim()); return this
    },
    delete() { action = 'delete'; return this },
    then(resolve, reject) {
      return transact(action !== 'read', execute)
        .then(data => ({ data, error: null }), error => ({ data: null, error }))
        .then(resolve, reject)
    },
  }
}
