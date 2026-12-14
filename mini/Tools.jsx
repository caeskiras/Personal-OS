import { useEffect, useState, useRef } from 'react'
import { Bell, Users, Link2, Copy, RefreshCw, Check, ChevronDown } from 'lucide-react'
import { share, transact } from './client'

const input = 'block w-full min-w-0 bg-bg rounded-xl border border-border-2 px-3 py-2.5 text-sm text-text focus:border-accent outline-none'
const primary = 'inline-flex items-center justify-center gap-2 min-h-10 rounded-xl bg-accent px-4 py-2 text-sm text-white disabled:opacity-50'
const quiet = 'inline-flex items-center justify-center gap-1 min-h-10 rounded-xl bg-surface px-3 py-2 text-sm text-text disabled:opacity-50'
const fmt = value => new Date(value).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
const localTime = value => {
  const d = new Date(value)
  return new Date(+d - d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

function AlarmForm({type,view}) {
  const [rows,setRows] = useState([])
  const [id,select] = useState(view?.match(/^(?:alarm|habit)_(.+)$/)?.[1] || '')
  const [note,setNote] = useState('')
  const [busy,setBusy] = useState(false)
  const task = type==='tasks'
  const load = () => transact(false, data => (data[type] || []).filter(r=>r.status!=='done'))
    .then(list=>{setRows(list); select(prev=>list.some(r=>r.id===prev)?prev:list[0]?.id || '')})
  useEffect(()=>{load().catch(()=>setNote('Не удалось загрузить список.'))},[type])
  const row=rows.find(r=>r.id===id)
  const when=task ? row?.notify_at : row?.notify_time
  async function save(value) {
    if (task && value && !(new Date(value)>new Date())) return setNote('Выберите будущее время.')
    setBusy(true)
    try {
      await transact(true,data=>{
        const target=data[type]?.find(r=>r.id===id && r.status!=='done')
        if (!target) throw Error()
        if (task) target.notify_at=value ? new Date(value).toISOString() : null
        else { target.notify_time=value || null; target.notify_zone=value ? zone : null }
      })
      await load()
      setNote(value?'Напоминание сохранено.':'Напоминание отключено.')
    } catch {setNote('Не удалось сохранить. Обновите список.')}
    finally {setBusy(false)}
  }
  return <section className="space-y-2">
    <div className="flex items-center justify-between"><b>{task?'Задачи':'Привычки'}</b>
      <button type="button" className={quiet} aria-label="Обновить список" onClick={()=>load().catch(()=>setNote('Ошибка загрузки'))}><RefreshCw size={15}/></button>
    </div>
    {!row ? <p className="text-subtle">{task?'Сначала добавьте задачу.':'Сначала добавьте привычку.'}</p> :
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();save(e.currentTarget.elements.alarm.value)}}>
      <select aria-label={task?'Задача':'Привычка'} className={input} value={id} onChange={e=>{select(e.target.value);setNote('')}}>
        {rows.map(r=><option key={r.id} value={r.id}>{r.notify_at||r.notify_time?'🔔 ':''}{task?r.title:r.name}</option>)}
      </select>
      <label className="block text-xs text-subtle">{task?'Напомнить один раз':'В дни привычки'} · {zone}
        <input key={id+(when||'')} name="alarm" className={input+' mt-1'} type={task?'datetime-local':'time'} required
          defaultValue={task?(when?localTime(when):localTime(Date.now()+3600000)):when||'09:00'}/>
      </label>
      {when && <p className="text-xs text-accent">{task ? (Date.parse(when)>Date.now()?fmt(when):'Время прошло') : when+' · '+row.notify_zone}</p>}
      <div className="flex flex-wrap gap-2"><button disabled={busy} className={primary}>Сохранить</button>
        {when && <button className={quiet} disabled={busy} type="button" onClick={()=>save(null)}>Отключить</button>}</div>
    </form>}
    <p role="status">{note}</p>
  </section>
}

function CopyLink({item}) {
  const url='https://t.me/personalos_posbot?start='+(item.kind==='slot'?'book_':'task_')+item.key
  const [status,setStatus]=useState('')
  const ref=useRef(null)
  async function copy() {
    try { await navigator.clipboard.writeText(url);setStatus('Скопировано') }
    catch {ref.current.select();setStatus('Скопируйте выделенную ссылку')}
  }
  return <div className="space-y-1">
    <input aria-label="Ссылка для приглашения" className={input} ref={ref} readOnly value={url} onFocus={e=>e.target.select()}/>
    <button className={quiet} onClick={copy}><Copy size={14}/>{status||'Копировать ссылку'}</button>
  </div>
}

function Shared({kind,view,onSlots}) {
  const slot=kind==='slot'
  const key=/^(book|task)_[0-9a-f-]{36}$/.test(view||'')?view.slice(5):undefined
  const [items,setItems]=useState(null)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [closing,setClosing]=useState('')
  const seq=useRef(0)
  async function load() {
    const n=++seq.current
    const list=await share('list',{key})
    if (n!==seq.current) return
    const visible=list.filter(r=>r.kind===kind && (!slot || r.state==='active' || Date.parse(r.starts)>Date.now()))
    setItems(visible.sort((a,b)=>Number(b.key===key)-Number(a.key===key)))
    if (slot) onSlots?.(visible.filter(r=>r.state==='active'||r.mine).map(r=>({
      id:r.key,start_at:r.starts,end_at:r.ends,status:'confirmed',guest_name:r.state==='pending'?'Резерв по ссылке':r.other?'@'+r.other:'Встреча по ссылке',
    })))
  }
  useEffect(()=>{
    const refresh=()=>{if (!document.hidden) load().catch(()=>setNotice('Не удалось обновить список.'))}
    refresh()
    document.addEventListener('visibilitychange',refresh)
    const timer=setInterval(refresh,45000)
    return ()=>{++seq.current;clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[key])
  async function run(op, fields, form) {
    if (busy) return
    setBusy(true);setNotice('')
    try {
      await share(op,fields)
      form?.reset()
      setClosing('')
      setNotice(({invite:'Приглашение создано. Если человек ещё не заходил в приложение, отправьте ему ссылку.',slot:'Ссылка готова. Отправьте её одному гостю.',accept:slot?'Вы записаны.':'Задача принята.',close:'Закрыто.',done:'Выполнено.',reopen:'Снова в работе.'})[op])
      await load().catch(()=>setNotice('Сохранено. Обновите список.'))
    } catch(e) {
      setNotice(e.status===401?'Откройте приложение заново.':e.status!==409?'Проверьте подключение и обновите список.':
        op==='invite'?'Проверьте свой Telegram-тег и тег получателя. Нельзя пригласить себя.':
        slot?'Время занято или ссылка недоступна.':'Приглашение недоступно или уже обработано.')
    } finally {setBusy(false)}
  }
  function submit(e) {
    e.preventDefault()
    const form=e.currentTarget, data=new FormData(form)
    if (slot) {
      const starts=new Date(data.get('starts'))
      if (!(starts>new Date())) return setNotice('Выберите будущее время.')
      run('slot',{starts:starts.toISOString(),minutes:Number(data.get('minutes'))},form)
    } else run('invite',{handle:data.get('handle').trim().replace(/^@/,'').toLowerCase(),title:data.get('title').trim()},form)
  }
  const guest=items?.some(r=>r.key===key&&!r.mine)
  return <div className="space-y-3">
    {!guest && !key && <form className="space-y-3" onSubmit={submit}>
      {slot ? <>
        <label className="block text-xs text-subtle">Начало · {zone}
          <input required name="starts" type="datetime-local" className={input+' mt-1'} defaultValue={localTime(Date.now()+3600000)}/></label>
        <select aria-label="Длительность" name="minutes" className={input} defaultValue="30">
          {[15,30,45,60,90,120].map(v=><option key={v} value={v}>{v} мин</option>)}</select>
        <p className="text-xs text-subtle">Ссылка резервирует это время. Первый гость, подтвердивший запись, займёт его. Напоминание обоим за 15 минут, если время ещё не прошло.</p>
      </> : <>
        <input required maxLength={150} className={input} name="title" placeholder="Название общей задачи"/>
        <input required className={input} name="handle" pattern="@?[A-Za-z0-9_]{4,32}" placeholder="@username" autoCapitalize="none" spellCheck={false}/>
        <p className="text-xs text-subtle">Укажите тег участника. Он увидит название и ваш тег до принятия. Приглашение действует 7 дней.</p>
      </>}
      <button disabled={busy} className={primary}>{slot?'Создать ссылку':'Пригласить'}</button>
    </form>}
    <p role="status" className="font-medium">{notice}</p>
    <div className="flex items-center justify-between gap-2">
      <b>{slot?'Встречи по ссылке':'Общие задачи'}</b>
      <button className={quiet} aria-label="Обновить" disabled={busy} onClick={()=>load().catch(()=>setNotice('Ошибка загрузки'))}><RefreshCw size={15}/></button>
    </div>
    {items && key && !items.some(r=>r.key===key) && <p>Ссылка недоступна. Проверьте аккаунт и срок приглашения.</p>}
    {items?.length===0 && !key && <p className="text-subtle">Пока пусто</p>}
    {items?.map(r=>{
      const pending=r.state==='pending'
      const action=(op,label,cls=quiet)=><button disabled={busy} className={cls} onClick={()=>run(op,{key:r.key})}>{label}</button>
      return <article key={r.key} className="rounded-xl border border-border bg-bg p-3 space-y-2 break-words">
        <h3 className="font-semibold">{slot?fmt(r.starts)+' · '+Math.round((Date.parse(r.ends)-Date.parse(r.starts))/60000)+' мин':r.title}</h3>
        <p className="text-xs text-subtle">{r.other?'@'+r.other+' · ':''}{pending?(r.mine?'Ожидает ответа':'Приглашение'):r.state==='done'?'Выполнено':slot?'Запись подтверждена':'В работе'}</p>
        {pending && r.mine && <CopyLink item={r}/>}
        {pending && !r.mine && slot && <p className="text-xs">Ваш часовой пояс · {zone}. Организатор увидит ваш тег, если он задан. Напоминание за 15 минут.</p>}
        <div className="flex gap-2 flex-wrap">
          {pending&&!r.mine&&action('accept',slot?'Подтвердить запись':'Принять',primary)}
          {!slot&&!pending&&(r.state==='done'?action('reopen','Вернуть в работу'):action('done',<><Check size={16}/>Готово</>,primary))}
          {!(slot&&pending&&!r.mine) && (closing===r.key?<>{action('close','Да, подтвердить')}<button className={quiet} onClick={()=>setClosing('')}>Назад</button></>:
            <button className={quiet} disabled={busy} onClick={()=>setClosing(r.key)}>{pending&&!r.mine?'Отклонить':slot?'Отменить':pending?'Отозвать':'Закрыть'}</button>)}
        </div>
      </article>
    })}
  </div>
}

export default function Tools({module,view,onSlots,hidden=false}) {
  const calendar=module==='calendar'
  const [pane,setPane]=useState(calendar&&view!=='meeting'&&view!=='calendar'? 'shared' :
    view==='shared'||view?.startsWith('task_')?'shared':view==='reminders'||/^(alarm|habit)_/.test(view||'')?'alarm':'')
  function toggle(id,label,Icon) {
    return <button className={quiet+' border border-border'} aria-expanded={pane===id} onClick={()=>setPane(pane===id?'':id)}>
      <Icon size={16} className="text-accent"/>{label}<ChevronDown size={14}/></button>
  }
  return <div className="mb-4 text-sm" hidden={hidden}>
    <div className="flex flex-wrap gap-2">
      {module!=='habits'&&toggle('shared',calendar?'Запись по ссылке':'Совместные',calendar?Link2:Users)}
      {!calendar&&toggle('alarm','Напоминания',Bell)}
    </div>
    {module!=='habits' && <div hidden={pane!=='shared'} className="mt-3 p-4 bg-card rounded-xl border border-border">
      <Shared kind={calendar?'slot':'task'} view={view} onSlots={onSlots}/>
    </div>}
    {pane==='alarm' && <div className="mt-3 p-4 bg-card rounded-xl border border-border space-y-4">
      <p className="text-xs text-subtle">Доставка в личный чат после /start. Чтобы вернуть отключённые уведомления, отправьте /alerts.</p>
      <AlarmForm type={module} view={view}/>
      {view==='reminders'&&<AlarmForm type="habits"/>}
    </div>}
  </div>
}
