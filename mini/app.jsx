import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useState } from 'react'
import { AuthProvider } from '../lib/auth'
import { OSProvider, useOS } from '../lib/store'
import { share, transact, connect, checkCloud, cloud, migrate, canClean, removeDeviceCopy, logout } from './client'
import { Route } from './navigation'
import { initialPath, launchView } from './client'
import ThemeProvider from '../app/components/ThemeProvider'
import TelegramProvider from '../app/components/TelegramProvider'
import OSLayout from '../app/components/OSLayout'
import HomeScreen from '../app/components/HomeScreen'
import ModuleStore from '../app/components/ModuleStore'
import ModuleView from '../app/components/ModuleView'
import AnalyticsScreen from '../app/components/AnalyticsScreen'
import Tools from './Tools'
import ThemeSwitcher from '../app/components/ThemeSwitcher'

function ReminderSettings() {
  const [prefs,setPrefs] = useState(null)
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  useEffect(() => {
    transact(false, data => data.reminder_settings || {}).then(setPrefs)
      .catch(() => setError('Не удалось загрузить настройки.'))
  }, [])
  async function toggle(key) {
    if (!prefs || saving) return
    const next = { ...prefs, [key]: prefs[key] === false }
    setSaving(true)
    setError('')
    try {
      await transact(true, data => { data.reminder_settings = next })
      setPrefs(next)
    } catch { setError('Не удалось сохранить настройки.') }
    finally { setSaving(false) }
  }
  return <section className="bg-card rounded-xl border border-border p-4 space-y-3">
    <h2 className="font-semibold">Уведомления в Telegram</h2>
    {prefs && [['tasks','Задачи','Укажите дату и время по значку колокольчика в задаче.'],
      ['habits','Привычки','В 12:00 и 18:00, если на сегодня остались невыполненные привычки.']].map(([key,title,description]) => (
      <button key={key} type="button" className="flex items-center justify-between gap-4 w-full text-left py-2 disabled:opacity-60"
        role="switch" aria-label={title} aria-checked={prefs[key] !== false} disabled={saving} onClick={() => toggle(key)}>
        <span><span className="block font-medium text-sm">{title}</span>
          <span className="block text-xs text-text-3 mt-1">{description}</span></span>
        <span className={'flex shrink-0 rounded-full w-11 p-1 '+(prefs[key] !== false ? 'bg-accent justify-end' : 'bg-muted justify-start')}>
          <span className="w-4 h-4 rounded-full bg-white"/>
        </span>
      </button>
    ))}
    <p className="text-xs text-text-3">Часовой пояс · {Intl.DateTimeFormat().resolvedOptions().timeZone}. Для доставки запустите бота командой /start. После /stop отправьте /alerts.</p>
    {error && <p role="alert">{error}</p>}
  </section>
}

function LocalSettings() {
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState('')
  async function perform() {
    try {
      if (confirm === 'logout') await logout()
      if (confirm === 'cleanup') {
        await removeDeviceCopy()
        setNotice('Локальная копия удалена. Записи в облаке сохранены.')
      }
    } catch { setNotice('Операция не подтверждена. Проверьте подключение и актуальность записей.') }
    finally { setConfirm('') }
  }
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
  return <section className="p-5 sm:p-8 max-w-4xl mx-auto space-y-5">
    <h1 className="text-2xl font-bold">Настройки</h1>
    {cloud && <ReminderSettings />}
    <ThemeSwitcher />
    <div className="bg-card rounded-xl border border-border p-4 space-y-3">
      {cloud ? <>
        <h2 className="font-semibold">Облачное хранилище</h2>
        <p className="text-sm text-text-3">Записи хранятся в Supabase и доступны через этот аккаунт Telegram. Для сохранения нужен интернет. Дождитесь подтверждения перед закрытием. Чтобы получить изменения с другого устройства, откройте приложение заново.</p>
      </> : <>
        <h2 className="font-semibold">Личное пространство на устройстве</h2>
        <p className="text-sm text-text-3">Записи хранятся в этом браузере без входа. На общем устройстве их могут увидеть другие пользователи. Очистка данных приложения удалит записи. Для синхронизации откройте Personal OS из Telegram.</p>
      </>}
      <button onClick={saveCopy} className="rounded-xl py-3 px-4 bg-accent text-white text-sm">Скачать данные в JSON</button>
      <p className="text-xs text-text-4">Файл содержит все ваши записи. Храните его в безопасном месте.</p>
      {cloud && (confirm ? <div className="space-y-3">
        <p className="text-sm">{confirm === 'logout'
          ? 'Завершить все сеансы Personal OS? Для нового входа откройте приложение через бота. Сам Telegram останется подключён.'
          : 'Удалить перенесённую копию с этого устройства? Вернуть локальную копию будет нельзя. Записи в облаке останутся.'}</p>
        <div className="flex gap-4">
          <button onClick={() => setConfirm('')}>Отмена</button>
          <button className="text-danger" onClick={perform}>{confirm === 'logout' ? 'Завершить сеансы' : 'Удалить копию'}</button>
        </div>
      </div> : <>
        {canClean() && <button className="block text-sm" onClick={() => setConfirm('cleanup')}>Удалить проверенную локальную копию</button>}
        <button className="block text-sm text-accent" onClick={() => setConfirm('logout')}>Выйти из Personal OS на всех устройствах</button>
      </>)}
      <p role="status" className="text-xs">{notice}</p>
    </div>
    <a className="block text-sm text-accent" href="./licenses.txt" target="_blank" rel="noreferrer">Лицензии</a>
  </section>
}

function InboxBanner({open}) {
  const [count,setCount]=useState(0)
  useEffect(()=>{
    let current=true
    const refresh=async()=>{
      if (document.hidden) return
      try {
        const rows=await share('list')
        if (current) setCount(rows.filter(r=>r.kind==='task' && !r.mine && r.state==='pending').length)
      } catch { /* The dashboard remains usable if the inbox is temporarily unavailable. */ }
    }
    refresh()
    const timer=setInterval(refresh,30000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{current=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[])
  return count ? <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-6xl mx-auto">
    <button className="w-full text-left text-sm bg-accent/10 text-accent rounded-xl px-4 py-3 font-semibold" onClick={open}>
      Приглашения в совместные задачи · {count} →
    </button>
  </div> : null
}

function Workspace({ path, ready, view, openInbox }) {
  const { isLoading } = useOS()
  const [taskAlerts,setTaskAlerts] = useState(true)
  useEffect(()=>{
    if (cloud && path==='/modules/tasks') transact(false,data=>data.reminder_settings?.tasks!==false).then(setTaskAlerts).catch(()=>{})
  },[path])
  if (isLoading) return <div className="p-6">Открываем Personal OS…</div>
  const pages = { '/home': HomeScreen, '/analytics': AnalyticsScreen, '/settings': LocalSettings, '/modules': ModuleStore }
  const Screen = pages[path]
  return <OSLayout activeRoute={path} showLocalNotice={!cloud}>
    {cloud && path==='/home' && <InboxBanner open={openInbox}/>}
    {Screen ? <Screen key={path} /> : <ModuleView taskAlerts={taskAlerts} Tools={cloud ? Tools : null} key={path} moduleId={path.split('/').pop()} launchView={view} notifications={ready.notifications} />}
  </OSLayout>
}

function SyncNotice({ status, start, retry }) {
  const info = {
    saving: 'Сохраняем в облаке…', saved: 'Сохранено в облаке',
    changed: 'На другом устройстве есть изменения.',
    401: 'Вход истёк или не подтверждён. Сохранение недоступно. Закройте приложение и откройте снова через Telegram.',
    409: 'На другом устройстве есть изменения. Последняя правка не сохранена.',
    413: 'Превышен размер хранилища. Последняя правка не сохранена.',
    422: 'Уже запланировано 100 напоминаний. Изменения не сохранены.',
    429: 'Слишком много запросов. Подождите минуту и обновите данные.',
    failed: 'Сохранение не подтверждено. Проверьте соединение и обновите данные.',
    load: cloud ? 'Не удалось открыть облако. Проверьте подключение.' : 'Разрешите хранение данных в браузере.',
  }
  const passive = ['saving','saved'].includes(status)
  return <div role="status" data-sync-notice={passive ? 'passive' : 'error'} className={start ? 'm-6 p-5 bg-card rounded-xl' :
    'fixed z-[9999] inset-x-3 top-16 mx-auto max-w-md text-sm rounded-xl border border-border bg-card shadow-lg p-3 text-center ' + (passive ? 'pointer-events-none' : '')}>
    {info[status] || info.failed}
    {!passive && status !== 401 && <button className="ml-2 text-accent font-semibold" onClick={retry}>Обновить</button>}
  </div>
}

function App() {
  const [path, setPath] = useState(initialPath)
  const [view, setView] = useState(launchView)
  const [ready, setReady] = useState(null)
  const [status, setStatus] = useState('')
  const [expired, setExpired] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [cover, setCover] = useState('')
  const [busy, setBusy] = useState(false)
  const router = useMemo(() => {
    const navigate = next => { setView(null); setPath(next) }
    return { push: navigate, replace: navigate }
  }, [])
  useEffect(() => {
    const notify = next => {
      if (next === 401) setExpired(true)
      else setStatus(next)
    }
    connect(notify).then(setReady, error => notify(error.status === 401 ? 401 : 'load'))
  }, [attempt])
  function retry() {
    setStatus('')
    setReady(null)
    setCover('')
    setPath('/home')
    setAttempt(n => n + 1)
  }
  useEffect(() => {
    if (status !== 'saved') return
    const timer = setTimeout(() => setStatus(''), 1500)
    return () => clearTimeout(timer)
  }, [status])
  useEffect(() => {
    if (!ready || !cloud || expired) return
    let sequence = 0
    const hide = () => {
      sequence++
      document.documentElement.dataset.posLocked = 'true'
      setCover('checking')
    }
    const resume = async () => {
      hide()
      if (document.hidden) return
      const current = sequence
      const ok = await checkCloud(true)
      if (current !== sequence || document.hidden) return
      if (ok) delete document.documentElement.dataset.posLocked
      setCover(ok ? '' : 'retry')
    }
    const check = () => { if (!document.hidden && !document.documentElement.dataset.posLocked) checkCloud() }
    if (document.hidden) hide()
    const pageshow = event => { if (event.persisted) resume() }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', pageshow)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('personal-os:pause', hide)
    window.addEventListener('personal-os:resume', resume)
    const timer = setInterval(check, 90000)
    return () => {
      sequence++
      clearInterval(timer)
      delete document.documentElement.dataset.posLocked
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', pageshow)
      window.removeEventListener('personal-os:pause', hide)
      window.removeEventListener('personal-os:resume', resume)
    }
  }, [!!ready, expired])
  async function copyRecords() {
    setBusy(true)
    try {
      await migrate(ready.first)
      setReady({ ...ready, canImport: false })
    } catch (e) { setStatus(e.status || 'failed') }
    finally { setBusy(false) }
  }
  // A later save notification cannot reopen a rejected session.
  if (expired) return <SyncNotice status={401} start />
  return <Route.Provider value={{ path, router }}>
    <TelegramProvider>
      {cover && <section className="p-6" role="status" data-privacy-cover="">
        {cover === 'checking' ? 'Проверяем доступ…' : <>
          <p>Не удалось проверить доступ. Подключитесь к интернету и повторите проверку.</p>
          <button className="py-3 text-accent" onClick={() => window.dispatchEvent(new Event('personal-os:resume'))}>Проверить снова</button>
        </>}
      </section>}
      {status && <SyncNotice status={status} start={!ready} retry={retry} />}
      {!ready ? (!status && <div role="status" aria-label="Загрузка" className="fixed inset-0 grid place-items-center">
        <img src="./avatar.jpg" alt="" width="68" height="68" className="rounded-2xl motion-safe:animate-pulse" />
      </div>) : ready.canImport ?
        <section className="m-5 p-5 space-y-4 rounded-xl border border-border bg-card">
          <h1 className="text-xl font-bold">Перенести записи в облако?</h1>
          <p>Записи с этого устройства скопируются в облако текущего аккаунта Telegram. Перед переносом проверьте, что выбрали нужный аккаунт и все записи ваши. Исходная копия останется на устройстве.</p>
          <button disabled={busy} className="w-full rounded-xl bg-accent text-white p-3" onClick={copyRecords}>Перенести мои записи</button>
          <button disabled={busy} className="w-full p-2" onClick={() => setReady({ ...ready, canImport: false })}>Продолжить без переноса</button>
        </section> :
        <AuthProvider><OSProvider><ThemeProvider><Workspace path={path} ready={ready} view={view} openInbox={()=>{setView('shared');setPath('/modules/tasks')}} /></ThemeProvider></OSProvider></AuthProvider>}
    </TelegramProvider>
  </Route.Provider>
}

createRoot(document.getElementById('root')).render(<App />)
