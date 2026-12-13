import { ALL_MODULES } from '../lib/modules'
import { openStore, query } from './database.mjs'

import { remote, cloudStore, importLocal } from './sync.mjs'
import { isTelegramLaunch } from '../lib/telegram.mjs'

const params = new URLSearchParams(location.hash.slice(1))
export const cloud = isTelegramLaunch(location.hash) || params.has('tgWebAppData')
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

export async function connect(notify) {
  if (!cloud) {
    transact = onDevice
    await transact(false, data => data.created)
    return {}
  }
  const initData = params.get('tgWebAppData')
  if (!initData) throw Object.assign(Error(), { status: 401 })
  const call = remote(initData, 'https://mufkxhjbcmudjfhgofpu.supabase.co/functions/v1/pos-sync')
  const snapshot = await call('read')
  user.id = 'tg-' + snapshot.account
  snapshot.workspace ??= initial(user.id)
  store = cloudStore(call, snapshot, notify)
  transact = store.transact
  let canImport = false
  try {
    canImport = await onDevice(false, data => !snapshot.workspace.imported?.includes(data.created) &&
      (Object.keys(data).some(k => !['user_modules','user_profiles'].includes(k) && data[k]?.some?.(r => r.id)) ||
        data.user_profiles[0]?.username !== 'На устройстве' || data.user_modules.some(m => !m.is_active)))
  } catch { /* IndexedDB is optional in cloud mode. */ }
  return { account: snapshot.account, canImport, first: snapshot.revision === 0 }
}

export const checkCloud = () => store?.check()
export async function migrate(first) {
  const source = await onDevice(false, data => data)
  await transact(true, data => importLocal(data, source, user.id, first))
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
