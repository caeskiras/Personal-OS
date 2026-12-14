'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { backTarget, bindScreen, bindTelegram, isTelegramLaunch } from '../../lib/telegram.mjs'

const ScreenContext = createContext(null)
export const useTelegramScreen = () => useContext(ScreenContext)
const TelegramContext = createContext(null)
export const useTelegram = () => useContext(TelegramContext)

export default function TelegramProvider({ children }) {
  const [screen,setScreen]=useState(null)
  const [app, setApp] = useState(null)
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (!isTelegramLaunch(location.hash)) return
    const activate = () => {
      const client = window.Telegram?.WebApp
      if (client?.platform && client.platform !== 'unknown') setApp(client)
    }
    if (window.Telegram?.WebApp) {
      activate()
      return
    }
    const script = document.createElement('script')
    script.src = 'https://telegram.org/js/telegram-web-app.js?65'
    script.addEventListener('load', activate)
    document.head.appendChild(script)
    return () => script.removeEventListener('load', activate)
  }, [])

  useEffect(() => {
    if (app) return bindTelegram(app, document.documentElement)
  }, [app])

  useEffect(() => {
    if (app) return bindScreen(app,setScreen)
  }, [app])

  useEffect(() => {
    if (!app?.isVersionAtLeast('6.1')) return
    const button = app.BackButton
    const target = backTarget(pathname)
    const goBack = () => {
      const event = new CustomEvent('personal-os:back', { cancelable: true })
      if (window.dispatchEvent(event) && target) router.replace(target)
    }
    if (target) button.show()
    else button.hide()
    button.onClick(goBack)
    return () => {
      button.offClick(goBack)
      button.hide()
    }
  }, [app, pathname, router])

  return <TelegramContext.Provider value={app}><ScreenContext.Provider value={screen}>{children}</ScreenContext.Provider></TelegramContext.Provider>
}
