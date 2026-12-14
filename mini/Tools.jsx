import { useEffect, useState, useRef } from 'react'
import { Users, Link2, Copy, RefreshCw, Check, ChevronDown } from 'lucide-react'
import DateTimeField, { DurationField } from '../app/components/modules/DateTimeField'
import { share } from './client'

const input = 'block w-full min-w-0 bg-bg rounded-xl border border-border-2 px-3 py-2.5 text-sm text-text focus:border-accent outline-none'
const primary = 'inline-flex items-center justify-center gap-2 min-h-10 rounded-xl bg-accent px-4 py-2 text-sm text-white disabled:opacity-50'
const quiet = 'inline-flex items-center justify-center gap-1 min-h-10 rounded-xl bg-surface px-3 py-2 text-sm text-text disabled:opacity-50'
const fmt = value => new Date(value).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
const localTime = value => {
  const d = new Date(value)
  return new Date(+d - d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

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

function SlotFields() {
  const [starts,setStarts] = useState(()=>localTime(Math.ceil((Date.now()+3600000)/900000)*900000))
  const [minutes,setMinutes] = useState(30)
  return <>
    <p className="text-xs text-text-3">Начало · {zone}</p>
    <input type="hidden" name="starts" value={starts}/>
    <input type="hidden" name="minutes" value={minutes}/>
    <DateTimeField value={starts} onChange={setStarts}/>
    <DurationField value={minutes} onChange={setMinutes}/>
    <p className="text-xs text-text-3">Время резервируется для одного гостя. После записи бот пришлёт подтверждение обоим. Напоминание за 15 минут, если до начала больше 15 минут.</p>
  </>
}

const incoming = r=>r.kind==='task' && !r.mine && r.state==='pending'
function Shared({kind,view,onSlots,onIncoming}) {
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
    const priority = r=>r.key===key ? 2 : incoming(r) ? 1 : 0
    setItems(visible.sort((a,b)=>priority(b)-priority(a)))
    if (!slot) onIncoming(visible.filter(incoming).length)
    if (slot) onSlots?.(visible.filter(r=>r.state==='active'||r.mine).map(r=>({
      id:r.key,start_at:r.starts,end_at:r.ends,status:'confirmed',guest_name:r.state==='pending'?'Резерв по ссылке':r.other?'@'+r.other:'Встреча по ссылке',
    })))
  }
  useEffect(()=>{
    const refresh=()=>{if (!document.hidden) load().catch(()=>setNotice('Не удалось обновить список.'))}
    refresh()
    document.addEventListener('visibilitychange',refresh)
    const timer=setInterval(refresh,15000)
    return ()=>{++seq.current;clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[key])
  async function run(op, fields, form) {
    if (busy) return
    setBusy(true);setNotice('')
    try {
      await share(op,fields)
      form?.reset()
      setClosing('')
      setNotice(({invite:'Приглашение сохранено на 7 дней. Если участник ещё не запускал бота, отправьте ему ссылку.',slot:'Ссылка готова. Отправьте её одному гостю.',accept:slot?'Вы записаны.':'Задача принята.',close:'Закрыто.',done:'Выполнено.',reopen:'Снова в работе.'})[op])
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
  const hasInbox=items?.some(incoming)
  return <div className="flex flex-col gap-3">
    {!key && <form className={'space-y-3 '+(hasInbox?'order-last border-t border-border pt-3':'')} onSubmit={submit}>
      {slot ? <SlotFields/> : <>
        <input required maxLength={150} className={input} name="title" placeholder="Название общей задачи"/>
        <input required className={input} name="handle" pattern="@?[A-Za-z0-9_]{4,32}" placeholder="@username" autoCapitalize="none" spellCheck={false}/>
        <p className="text-xs text-subtle">Укажите тег участника. Он увидит название и ваш тег до принятия. Приглашение действует 7 дней.</p>
      </>}
      <button disabled={busy} className={primary}>{slot?'Создать ссылку':'Пригласить'}</button>
    </form>}
    {notice && <p role="status" className="font-medium">{notice}</p>}
    <div className="flex items-center justify-between gap-2">
      <b>{hasInbox?'Входящие приглашения':slot?'Встречи по ссылке':'Общие задачи'}</b>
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
  const [open,setOpen]=useState(calendar ? !['meeting','calendar'].includes(view) :
    view==='shared'||view?.startsWith('task_'))
  const [count,setCount]=useState(0)
  useEffect(()=>{ if(count>0) setOpen(true) },[count])
  const panel=useRef(null)
  const [wide,setWide]=useState(false)
  useEffect(()=>{
    const board=panel.current?.closest('.task-board')
    if (!board || calendar || !window.ResizeObserver) return
    const resize=new ResizeObserver(([entry])=>setWide(entry.contentRect.width>=880 && !!panel.current?.closest('.task-columns')))
    resize.observe(board)
    return ()=>resize.disconnect()
  },[])
  const Icon=calendar?Link2:Users
  return <div ref={panel} className="mb-4 text-sm min-w-0" hidden={hidden}>
    {wide ? <h2 className="text-base font-semibold flex items-center gap-2 h-8"><Users size={18} className="text-accent"/>Совместные задачи</h2> :
    <button className={quiet+' border border-border'} aria-expanded={!!open} onClick={()=>setOpen(!open)}>
      <Icon size={16} className="text-accent"/>{calendar?'Запись по ссылке':'Совместные'}{count>0 && <span className="text-accent"> · Входящие ({count})</span>}<ChevronDown size={14}/>
    </button>}
    <div hidden={!open&&!wide} className="mt-3 p-4 bg-card rounded-xl border border-border">
      <Shared onIncoming={setCount} kind={calendar?'slot':'task'} view={view} onSlots={onSlots}/>
    </div>
  </div>
}
