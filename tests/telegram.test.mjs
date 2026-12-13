import test from 'node:test'
import assert from 'node:assert/strict'
import { backTarget, isTelegramLaunch, syncInsets } from '../lib/telegram.mjs'

test('only Telegram launch metadata enables the client shell', () => {
  assert.equal(isTelegramLaunch('#tgWebAppVersion=8.0&tgWebAppPlatform=ios'), true)
  assert.equal(isTelegramLaunch('#access_token=example&type=recovery'), false)
  assert.equal(isTelegramLaunch('#tgWebAppData=example'), false)
  assert.equal(isTelegramLaunch(''), false)
})

test('back targets stay within the application and never return home to sign-in', () => {
  assert.equal(backTarget('/modules/tasks'), '/modules')
  for (const route of ['/settings', '/analytics', '/modules']) assert.equal(backTarget(route), '/home')
  assert.equal(backTarget('/auth/forgot'), '/auth')
  for (const route of ['/auth', '/home', '/onboarding', '/book/guest']) assert.equal(backTarget(route), null)
})

test('Telegram margins include both device and content offsets and reset on rotation', () => {
  const values = {}
  const style = { setProperty(key, value) { values[key] = value } }
  syncInsets({ safeAreaInset: { top: 24, bottom: 12, left: -1 }, contentSafeAreaInset: { top: 42, right: NaN } }, style)
  assert.deepEqual(values, { '--mini-top': '66px', '--mini-bottom': '12px', '--mini-left': '0px', '--mini-right': '0px' })
  syncInsets({}, style)
  assert.ok(Object.values(values).every(v => v === '0px'))
})
