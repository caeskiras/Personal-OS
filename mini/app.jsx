import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useState } from 'react'
import { AuthProvider } from '../lib/auth'
import { OSProvider, useOS } from '../lib/store'
import { transact, connect, checkCloud, cloud, migrate } from './client'
import { Route } from './navigation'
import ThemeProvider from '../app/components/ThemeProvider'
import TelegramProvider from '../app/components/TelegramProvider'
import OSLayout from '../app/components/OSLayout'
import HomeScreen from '../app/components/HomeScreen'
import ModuleStore from '../app/components/ModuleStore'
import ModuleView from '../app/components/ModuleView'
import AnalyticsScreen from '../app/components/AnalyticsScreen'
import ThemeSwitcher from '../app/components/ThemeSwitcher'

function LocalSettings({ account }) {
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
      {cloud ? <>
        <h2 className="font-semibold">Telegram · {account}</h2>
        <p className="text-sm text-text-3">Записи хранятся в Supabase и доступны через этот аккаунт Telegram. Для сохранения нужен интернет. Дождитесь подтверждения перед закрытием. Чтобы получить изменения с другого устройства, откройте приложение заново.</p>
      </> : <>
        <h2 className="font-semibold">Личное пространство на устройстве</h2>
        <p className="text-sm text-text-3">Записи хранятся в этом браузере без входа. На общем устройстве их могут увидеть другие пользователи. Очистка данных приложения удалит записи. Для синхронизации откройте Personal OS из Telegram.</p>
      </>}
      <button onClick={saveCopy} className="rounded-xl py-3 px-4 bg-accent text-white text-sm">Скачать данные в JSON</button>
      <p className="text-xs text-text-4">Файл содержит все ваши записи. Храните его в безопасном месте.</p>
      <p role="status" className="text-xs">{notice}</p>
    </div>
    <a className="block text-sm text-accent" href="./licenses.txt" target="_blank" rel="noreferrer">Лицензии</a>
  </section>
}

function Workspace({ path, account }) {
  const { isLoading } = useOS()
  if (isLoading) return <div className="p-6">Открываем Personal OS…</div>
  const pages = { '/home': HomeScreen, '/analytics': AnalyticsScreen, '/settings': LocalSettings, '/modules': ModuleStore }
  const Screen = pages[path]
  return <OSLayout activeRoute={path} storageLabel={cloud ? 'Синхронизация включена · Telegram ID ' + account : null}>
    {Screen ? <Screen key={path} account={account} /> : <ModuleView key={path} moduleId={path.split('/').pop()} />}
  </OSLayout>
}

function SyncNotice({ status, start }) {
  const info = {
    saving: 'Сохраняем в облаке…', saved: 'Сохранено в облаке',
    changed: 'На другом устройстве есть изменения.',
    401: 'Вход истёк или не подтверждён. Сохранение недоступно. Закройте приложение и откройте снова через Telegram.',
    409: 'На другом устройстве есть изменения. Последняя правка не сохранена.',
    413: 'Превышен размер хранилища. Последняя правка не сохранена.',
    failed: 'Сохранение не подтверждено. Проверьте соединение и обновите данные.',
    load: cloud ? 'Не удалось открыть облако. Проверьте подключение.' : 'Разрешите хранение данных в браузере.',
  }
  const passive = ['saving','saved'].includes(status)
  return <div role="status" className={start ? 'm-6 p-5 bg-card rounded-xl' :
    'fixed z-[9999] inset-x-3 top-16 mx-auto max-w-md text-sm rounded-xl border border-border bg-card shadow-lg p-3 text-center ' + (passive ? 'pointer-events-none' : '')}>
    {info[status] || info.failed}
    {!passive && status !== 401 && <button className="ml-2 text-accent font-semibold" onClick={() => location.reload()}>Обновить</button>}
  </div>
}

function App() {
  const [path, setPath] = useState('/home')
  const [ready, setReady] = useState(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const router = useMemo(() => ({ push: setPath, replace: setPath }), [])
  useEffect(() => {
    connect(setStatus).then(setReady, error => setStatus(error.status === 401 ? 401 : 'load'))
  }, [])
  useEffect(() => {
    if (status !== 'saved') return
    const timer = setTimeout(() => setStatus(''), 1500)
    return () => clearTimeout(timer)
  }, [status])
  useEffect(() => {
    if (!ready || !cloud) return
    const check = () => { if (!document.hidden) checkCloud() }
    document.addEventListener('visibilitychange', check)
    const timer = setInterval(check, 90000)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [ready])
  async function copyRecords() {
    setBusy(true)
    try {
      await migrate(ready.first)
      setReady({ ...ready, canImport: false })
    } catch (e) { setStatus(e.status || 'failed') }
    finally { setBusy(false) }
  }
  return <Route.Provider value={{ path, router }}>
    <TelegramProvider>
      {status && <SyncNotice status={status} start={!ready} />}
      {!ready ? (!status && <p className="p-6">Открываем хранилище…</p>) : ready.canImport ?
        <section className="m-5 p-5 space-y-4 rounded-xl border border-border bg-card">
          <h1 className="text-xl font-bold">Перенести записи в облако?</h1>
          <p>На устройстве есть локальные записи. Перенос скопирует их в Supabase для Telegram ID {ready.account}. Выбирайте перенос, только если все записи ваши. Исходная копия останется на устройстве.</p>
          <button disabled={busy} className="w-full rounded-xl bg-accent text-white p-3" onClick={copyRecords}>Перенести мои записи</button>
          <button disabled={busy} className="w-full p-2" onClick={() => setReady({ ...ready, canImport: false })}>Продолжить без переноса</button>
        </section> :
        <AuthProvider><OSProvider><ThemeProvider><Workspace path={path} account={ready.account} /></ThemeProvider></OSProvider></AuthProvider>}
    </TelegramProvider>
  </Route.Provider>
}

createRoot(document.getElementById('root')).render(<App />)
