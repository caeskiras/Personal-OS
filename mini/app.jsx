import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useState } from 'react'
import { AuthProvider } from '../lib/auth'
import { OSProvider, useOS } from '../lib/store'
import { transact } from './client'
import { Route } from './navigation'
import ThemeProvider from '../app/components/ThemeProvider'
import TelegramProvider from '../app/components/TelegramProvider'
import OSLayout from '../app/components/OSLayout'
import HomeScreen from '../app/components/HomeScreen'
import ModuleStore from '../app/components/ModuleStore'
import ModuleView from '../app/components/ModuleView'
import AnalyticsScreen from '../app/components/AnalyticsScreen'
import ThemeSwitcher from '../app/components/ThemeSwitcher'

function LocalSettings() {
  const [notice, setNotice] = useState('')
  async function saveCopy() {
    try {
      const records = await transact(false, data => data)
      const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'personal-os-' + new Date().toISOString().slice(0, 10) + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      setNotice('Проверьте загрузки. Некоторые версии Telegram не поддерживают скачивание файлов.')
    } catch { setNotice('Не удалось прочитать данные на устройстве.') }
  }
  return <section className="p-5 max-w-xl mx-auto space-y-5">
    <h1 className="text-2xl font-bold">Настройки</h1>
    <ThemeSwitcher />
    <div className="bg-card rounded-xl border border-border p-4 space-y-3">
      <h2 className="font-semibold">Личное пространство на устройстве</h2>
      <p className="text-sm text-text-3">Записи хранятся в этом браузере без входа. На общем устройстве их могут увидеть другие пользователи. Очистка данных приложения удалит записи. Синхронизация и публичные ссылки записи недоступны.</p>
      <button onClick={saveCopy} className="rounded-xl py-3 px-4 bg-accent text-white text-sm">Скачать данные в JSON</button>
      <p className="text-xs text-text-4">Файл содержит все ваши записи. Храните его в безопасном месте.</p>
      <p role="status" className="text-xs">{notice}</p>
    </div>
    <a className="block text-sm text-accent" href="./licenses.txt" target="_blank" rel="noreferrer">Лицензии</a>
  </section>
}

function Workspace({ path }) {
  const { isLoading } = useOS()
  if (isLoading) return <div className="p-6">Открываем Personal OS…</div>
  const pages = { '/home': HomeScreen, '/analytics': AnalyticsScreen, '/settings': LocalSettings, '/modules': ModuleStore }
  const Screen = pages[path]
  return <OSLayout activeRoute={path}>
    {Screen ? <Screen key={path} /> : <ModuleView key={path} moduleId={path.split('/').pop()} />}
  </OSLayout>
}

function App() {
  const [path, setPath] = useState('/home')
  const [ready, setReady] = useState(null)
  const router = useMemo(() => ({ push: setPath, replace: setPath }), [])
  useEffect(() => {
    transact(false, data => !!data.created).then(setReady, () => setReady(false))
  }, [])
  return <Route.Provider value={{ path, router }}>
    <TelegramProvider>
      {ready === null ? <p className="p-6">Открываем хранилище…</p> : !ready
        ? <p className="p-6">Хранилище недоступно. Разрешите сохранение данных в браузере и откройте приложение снова.</p>
        : <AuthProvider><OSProvider><ThemeProvider><Workspace path={path} /></ThemeProvider></OSProvider></AuthProvider>}
    </TelegramProvider>
  </Route.Provider>
}

createRoot(document.getElementById('root')).render(<App />)
