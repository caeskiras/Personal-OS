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
  const events = ['safeAreaChanged', 'contentSafeAreaChanged', 'viewportChanged']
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
