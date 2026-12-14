// Launch parameters identify a presentation mode only. Supabase owns identity.
export function isTelegramLaunch(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  return !!(params.get('tgWebAppVersion') && params.get('tgWebAppPlatform'))
}

export function backTarget(pathname) {
  if (pathname.startsWith('/modules/')) return '/modules'
  if (['/modules', '/analytics', '/settings'].includes(pathname)) return '/home'
  if (pathname === '/auth/forgot') return '/auth'
  return null
}

export function syncInsets(app, style) {
  for (const edge of ['top', 'right', 'bottom', 'left']) {
    const inset = value => Number.isFinite(value) && value >= 0 ? value : 0
    const px = inset(app.safeAreaInset?.[edge]) + inset(app.contentSafeAreaInset?.[edge])
    style.setProperty('--mini-' + edge, px + 'px')
  }
}

export function bindTelegram(app, root) {
  const resize = () => syncInsets(app, root.style)
  const updateColors = () => {
    const rgb = getComputedStyle(root).getPropertyValue('--bg-rgb').trim().split(/\s+/)
    if (rgb.length !== 3 || !rgb.every(v => /^\d+$/.test(v) && Number(v) <= 255)) return
    const color = '#' + rgb.map(c => Number(c).toString(16).padStart(2, '0')).join('')
    if (app.isVersionAtLeast('6.9')) app.setHeaderColor(color)
    if (app.isVersionAtLeast('6.1')) app.setBackgroundColor(color)
    if (app.isVersionAtLeast('7.10')) app.setBottomBarColor(color)
  }
  root.dataset.telegram = 'true'
  resize()
  updateColors()
  const observer = new MutationObserver(updateColors)
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
  const events = ['safeAreaChanged', 'contentSafeAreaChanged', 'viewportChanged', 'fullscreenChanged']
  const pause = () => window.dispatchEvent(new Event('personal-os:pause'))
  const resume = () => window.dispatchEvent(new Event('personal-os:resume'))
  app.onEvent('deactivated', pause)
  app.onEvent('activated', resume)
  for (const event of events) app.onEvent(event, resize)
  app.ready()
  app.expand()
  return () => {
    observer.disconnect()
    app.offEvent('deactivated', pause)
    app.offEvent('activated', resume)
    for (const event of events) app.offEvent(event, resize)
    delete root.dataset.telegram
    for (const edge of ['top', 'right', 'bottom', 'left']) root.style.removeProperty('--mini-' + edge)
  }
}

export function largeClient(platform, screen, navigator) {
  if (['tdesktop','macos','unigram'].includes(platform)) return true
  if (/iPad/i.test(navigator.userAgent) ||
      (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)) return true
  const side=Math.min(screen.width, screen.height)
  if (['ios','android','android_x'].includes(platform)) return side>=600
  return side>=600 || /Windows NT|Macintosh|X11/.test(navigator.userAgent)
}

// A request can be refused, ignored or delayed. Only Telegram's confirmed state
// changes the device preference, including exits through its native controls.
export function bindScreen(app, update, env=window) {
  if (!largeClient(app.platform,env.screen,env.navigator) ||
      !app.isVersionAtLeast('8.0') || !app.requestFullscreen || !app.exitFullscreen) return
  const key='personal-os:fullscreen'
  let requested=true, active=!!app.isFullscreen, timer, pending=false, manual=false
  try { requested=env.localStorage.getItem(key)!=='window' } catch {}
  const render=(error='')=>update({active,pending,error,toggle:()=>request(true)})
  function changed() {
    clearTimeout(timer)
    pending=false
    const next=!!app.isFullscreen
    if (next!==active) {
      active=next
      try { env.localStorage.setItem(key,active?'full':'window') } catch {}
    }
    render()
  }
  function failed() {
    if (!pending) return
    if (!!app.isFullscreen!==active) return changed()
    clearTimeout(timer)
    pending=false
    render(manual?'Telegram не изменил размер окна. Попробуйте развернуть окно вручную.':'')
  }
  function request(userAction) {
    if (pending) return
    pending=true
    manual=userAction
    render()
    timer=setTimeout(failed,2500)
    try {
      if (active) app.exitFullscreen()
      else app.requestFullscreen()
    } catch { failed() }
  }
  app.onEvent('fullscreenChanged',changed)
  app.onEvent('fullscreenFailed',failed)
  if (requested && !active) request(false)
  else render()
  return ()=>{
    clearTimeout(timer)
    app.offEvent('fullscreenChanged',changed)
    app.offEvent('fullscreenFailed',failed)
  }
}
