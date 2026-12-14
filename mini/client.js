import { ALL_MODULES } from '../lib/modules'
import { openStore, query } from './database.mjs'

import { remote, cloudStore, importLocal } from './sync.mjs'
import { isTelegramLaunch } from '../lib/telegram.mjs'

const params = new URLSearchParams(location.hash.slice(1))
export const launchView = new URLSearchParams(location.search).get('view') || params.get('tgWebAppStartParam')
export const initialPath = launchView?.startsWith('habit_') ? '/modules/habits' : launchView?.startsWith('alarm_') ? '/modules/tasks'
  : launchView === 'reminders' ? '/settings' : launchView === 'shared' || launchView?.startsWith('task_') ? '/modules/tasks'
  : ['meetings','meeting','link'].includes(launchView) || launchView?.startsWith('book_') ? '/modules/calendar'
  : ALL_MODULES.some(m => m.id === launchView) ? '/modules/' + launchView
  : ['analytics','settings','modules'].includes(launchView) ? '/' + launchView : '/home'
export const cloud = isTelegramLaunch(location.hash) || params.has('tgWebAppData')
const call = cloud && params.get('tgWebAppData')
  ? remote(params.get('tgWebAppData'), 'https://mufkxhjbcmudjfhgofpu.supabase.co/functions/v1/pos-sync')
  : null
if (cloud) {
  // Keep the SDK's display parameters, never expose launch credentials to it or to browser history.
  params.delete('tgWebAppData')
  if (!params.has('tgWebAppPlatform')) params.set('tgWebAppData', '')
  history.replaceState(null, '', location.pathname + location.search + '#' + params.toString())
}
const initial = userId => ({
  created: new Date().toISOString(),
  user_profiles: [{ user_id: userId, username: userId === 'local' ? 'На устройстве' : 'Telegram', onboarding_completed: true }],
  user_modules: ALL_MODULES.map(({ id }, position) => ({
    module_id: id, user_id: userId, position, is_active: true,
  })),
})

let local
const onDevice = (...args) => (local ??= openStore('personal-os-mini-v1', initial('local')))(...args)
const user = { id: 'local', email: '' }
export let transact
let store
let authenticated = false
let cleanup
let generation = 0

export async function connect(notify) {
  if (!cloud) {
    transact = onDevice
    await transact(false, data => data.created)
    return {}
  }
  if (!call) throw Object.assign(Error(), { status: 401 })
  const snapshot = await call(authenticated ? 'read' : 'login')
  authenticated = true
  user.id = 'tg-' + snapshot.account
  snapshot.workspace ??= initial(user.id)
  const current = ++generation
  store = cloudStore(call, snapshot, value => {
    if (value === 401) cleanup = null
    if (generation === current || value === 401) notify(value)
  })
  transact = store.transact
  let canImport = false
  try {
    canImport = await onDevice(false, data => !snapshot.workspace.imported?.includes(data.created) &&
      (Object.keys(data).some(k => !['user_modules','user_profiles'].includes(k) && data[k]?.some?.(r => r.id)) ||
        data.user_profiles[0]?.username !== 'На устройстве' || data.user_modules.some(m => !m.is_active)))
  } catch { /* IndexedDB is optional in cloud mode. */ }
  return { canImport, first: snapshot.revision === 0, notifications: snapshot.notifications === true }
}

export async function share(op, fields={}) {
  if (!call || !authenticated) throw Error()
  const response = await call('share',{op,...fields})
  if (response.account!==(user.id.slice(3)) || !response.shared) throw Error()
  return response.shared
}

export const checkCloud = resuming => store?.check(resuming)
export const logout = () => store.logout()
export const canClean = () => !!cleanup
const canonical = data => JSON.stringify(data, (_, value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value)

export async function migrate(first) {
  const source = await onDevice(false, data => data)
  await transact(true, data => importLocal(data, source, user.id, first))
  // Only offer cleanup after an exact round trip of the migrated workspace.
  if (!first) return
  try {
    const copy = await call('read')
    const expected = await transact(false, data => data)
    const complete = Object.entries(source).every(([key, rows]) =>
      !Array.isArray(rows) || rows.length === (expected[key]?.length ?? 0))
    if (complete && canonical(copy.workspace) === canonical(expected)) cleanup = canonical(source)
  } catch { /* Leave the device copy intact if verification is unavailable. */ }
}

export async function removeDeviceCopy() {
  if (!cleanup || !await checkCloud(true)) throw Error()
  await onDevice(true, data => {
    if (!cleanup || canonical(data) !== cleanup) throw Error()
    for (const key of Object.keys(data)) delete data[key]
    Object.assign(data, initial('local'))
  })
  cleanup = null
}
export const supabase = {
  from: table => query(table, transact),
  auth: {
    async getSession() { return { data: { session: { user } } } },
    async getUser() {
      const created_at = await transact(false, data => data.created)
      return { data: { user: { ...user, created_at } } }
    },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } } },
  },
}
