import { ALL_MODULES } from '../lib/modules'
import { openStore, query } from './database.mjs'

// This is a local workspace. Never use launch data as proof of identity.
const userId = 'local'
export const transact = openStore('personal-os-mini-v1', {
  created: new Date().toISOString(),
  user_profiles: [{ user_id: userId, username: 'На устройстве', onboarding_completed: true }],
  user_modules: ALL_MODULES.map(({ id }, position) => ({
    module_id: id, user_id: userId, position, is_active: true,
  })),
})

const user = { id: userId, email: '' }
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
