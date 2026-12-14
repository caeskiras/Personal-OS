import test from 'node:test'
import assert from 'node:assert/strict'
import { largeClient, bindScreen, backTarget, isTelegramLaunch, syncInsets } from '../lib/telegram.mjs'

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

test('fullscreen targets a tablet or desktop even if the Mini App starts narrow',()=>{
  const phone={width:390,height:844}, nav={userAgent:'test'}
  assert.equal(largeClient('ios',phone,nav),false)
  assert.equal(largeClient('android',{width:844,height:390},nav),false)
  assert.equal(largeClient('tdesktop',phone,nav),true)
  assert.equal(largeClient('ios',{width:820,height:1180},nav),true)
  assert.equal(largeClient('ios',phone,{platform:'MacIntel',maxTouchPoints:5}),true)
})
test('fullscreen requests once and remembers confirmed exits, retry and refusal',()=>{
  const events={}
  let value, state, requests=0
  const app={platform:'tdesktop',isVersionAtLeast:()=>true,isFullscreen:false,
    requestFullscreen(){requests++},exitFullscreen(){this.isFullscreen=false;events.fullscreenChanged()},
    onEvent(k,fn){events[k]=fn},offEvent(k){delete events[k]}}
  const env={screen:{},navigator:{},localStorage:{getItem:()=>value,setItem:(_,v)=>{value=v}}}
  const attach=()=>bindScreen(app,next=>{state=next},env)
  let dispose=attach()
  assert.equal(requests,1)
  events.fullscreenFailed()
  assert.equal(state.active,false)
  assert.equal(value,undefined)
  state.toggle()
  app.isFullscreen=true;events.fullscreenChanged()
  assert.equal(value,'full')
  state.toggle()
  assert.equal(value,'window')
  dispose()
  dispose=attach()
  assert.equal(requests,2)
  state.toggle()
  events.fullscreenFailed()
  assert.ok(state.error)
  assert.equal(value,'window')
  dispose()
  assert.deepEqual(events,{})
})
