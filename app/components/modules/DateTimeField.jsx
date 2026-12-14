'use client'

import { useState, useEffect, useRef } from 'react'
import { CalendarDays, Clock } from 'lucide-react'
import DatePicker from './DatePicker'
import { getTodayStr } from '../../../lib/tasks-selectors'

const pad = n => String(n).padStart(2,'0')
const choice = active => 'rounded-lg min-h-9 text-sm tabular-nums transition-colors ' +
  (active ? 'bg-accent text-white' : 'bg-bg border border-border text-text hover:border-accent')

export function DurationField({value,onChange}) {
  return <fieldset className="min-w-0">
    <legend className="text-xs text-text-3 mb-2">Длительность, мин</legend>
    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
      {[15,30,45,60,90,120].map(n=><button type="button" key={n} aria-pressed={value===n}
        className={choice(value===n)} onClick={()=>onChange(n)}>{n}</button>)}
    </div>
  </fieldset>
}

// Keep local wall time until submit. Pickers expand inside the card even in a narrow WebView.
export default function DateTimeField({value,onChange}) {
  const [panel,setPanel]=useState('')
  const field=useRef(null)
  useEffect(()=>{
    if (!panel) return
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    field.current?.scrollIntoView({block:'nearest',behavior:reduce?'instant':'smooth'})
  },[panel])
  const [date,time]=value.split('T')
  const [hour,minute]=time.split(':')
  const label=new Date(date+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'})
  const choosingHours=panel==='hour'
  const timeOpen=choosingHours||panel==='minute'
  function pick(n) {
    onChange(date+'T'+(choosingHours?pad(n)+':'+minute:hour+':'+pad(n)))
    setPanel(choosingHours?'minute':'')
  }
  return <div ref={field} className="w-full min-w-0 space-y-2 scroll-my-3">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
      <button type="button" aria-label={'Дата · '+date} aria-expanded={panel==='date'}
        className={choice(panel==='date')+' flex items-center justify-center gap-1 px-1 min-h-11'}
        onClick={()=>setPanel(panel==='date'?'':'date')}>
        <CalendarDays size={15} className="shrink-0"/><span className="truncate">{label}</span>
      </button>
      <button type="button" aria-label={'Время · '+time} aria-expanded={timeOpen}
        className={choice(timeOpen)+' flex items-center justify-center gap-1 px-3 min-h-11'}
        onClick={()=>setPanel(timeOpen?'':'hour')}><Clock size={15}/>{time}</button>
    </div>
    {panel==='date' && <DatePicker inline min={getTodayStr()} value={date}
      onChange={next=>{onChange(next+'T'+time);setPanel('')}}/>}
    {timeOpen && <div className="border border-border rounded-xl p-2 space-y-2">
      <div className="grid grid-cols-2 gap-1">
        <button type="button" className={choice(choosingHours)} onClick={()=>setPanel('hour')}>Часы · {hour}</button>
        <button type="button" className={choice(!choosingHours)} onClick={()=>setPanel('minute')}>Минуты · {minute}</button>
      </div>
      <div className="grid grid-cols-6 gap-1 max-h-60 overflow-y-auto overscroll-contain" key={panel}>
        {Array.from({length:choosingHours?24:60},(_,n)=><button type="button" key={n}
          aria-label={(choosingHours?'Час · ':'Минута · ')+pad(n)} className={choice(pad(n)===(choosingHours?hour:minute))} onClick={()=>pick(n)}>{pad(n)}</button>)}
      </div>
    </div>}
  </div>
}
