'use client'

import { useState, useRef } from 'react'
import { Pencil, Eraser, Undo2, Redo2, Trash2 } from 'lucide-react'

const ink = ['#18213b','#6453e6','#0284c7','#0d9488','#e44963','#ed9129','#ffffff']
const limit = 64000

export default function Sketch({lines=[],onChange}) {
  const [open,setOpen]=useState(false)
  const [color,setColor]=useState(0)
  const [width,setWidth]=useState(5)
  const [redo,setRedo]=useState([])
  const [draft,setDraft]=useState(null)
  const [full,setFull]=useState(false)
  const pen=useRef(null)
  const start=e=>{
    if (!onChange || !open || pen.current || !e.isPrimary || e.button!==0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pen.current={id:e.pointerId,points:'',space:limit-JSON.stringify(lines).length}
    draw(e)
  }
  function draw(e) {
    const current=pen.current
    if (!current || current.id!==e.pointerId) return
    const box=e.currentTarget.getBoundingClientRect()
    const x=Math.round(600*(e.clientX-box.left)/box.width)
    const y=Math.round(380*(e.clientY-box.top)/box.height)
    if (Math.hypot(current.x-x,current.y-y)<2) return
    if(current.points.length+42>=current.space){setFull(true);return}
    current.points+=(current.points?'L':'M')+x+' '+y
    current.x=x;current.y=y
    setDraft({color,width,path:current.points+'l0 .1'})
  }
  function finish(e) {
    const current=pen.current
    if (!current || current.id!==e.pointerId) return
    pen.current=null
    if(current.points){
      onChange([...lines,{color,width,path:current.points+'l0 .1'}])
      setRedo([])
    }
    setDraft(null)
  }
  const pad=<svg viewBox="0 0 600 380" aria-label="Рисунок" className="block rounded-xl bg-white w-full select-none"
    style={{touchAction:open?'none':'auto',cursor:open?'crosshair':'default'}}
    onPointerDown={start} onPointerMove={draw} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    {(draft?[...lines,draft]:lines).map((line,i)=><path key={i} d={line.path} stroke={ink[line.color]||ink[0]}
      strokeWidth={line.width} strokeLinejoin="round" strokeLinecap="round" fill="none"/>)}
  </svg>
  if (!onChange) return lines.length?<div className="w-28 mt-2">{pad}</div>:null
  const tool='rounded-lg p-2 text-subtle bg-surface disabled:opacity-30'
  return <section className="space-y-2 shrink-0">
    <button className="inline-flex items-center gap-2 text-sm text-accent py-2" onClick={()=>setOpen(!open)}>
      <Pencil size={16}/>{open?'Закончить рисунок':lines.length?'Продолжить рисунок':'Рисовать'}</button>
    {open && <div className="flex items-center gap-2 flex-wrap">
      {ink.map((c,i)=><button key={c} aria-label={['Графит','Фиолетовый','Синий','Зелёный','Розовый','Оранжевый','Ластик'][i]}
        aria-pressed={i===color} onClick={()=>setColor(i)} style={{background:c}}
        className={'rounded-full w-7 h-7 flex items-center justify-center text-black '+(color===i?'ring-2 ring-accent ring-offset-2':'')}>
        {i===6&&<Eraser size={16}/>}</button>)}
      <div className="flex items-center gap-2 w-full">
      <input aria-label="Толщина линии" className="w-24 flex-1 accent-accent" type="range" min="2" max="30" value={width} onChange={e=>setWidth(+e.target.value)}/>
      <button aria-label="Отменить штрих" className={tool} disabled={!lines.length} onClick={()=>{
        setRedo([...redo,[lines.at(-1)]]);onChange(lines.slice(0,-1));setFull(false)
      }}><Undo2 size={17}/></button>
      <button aria-label="Вернуть штрих" className={tool} disabled={!redo.length} onClick={()=>{
        onChange([...lines,...redo.at(-1)]);setRedo(redo.slice(0,-1))
      }}><Redo2 size={17}/></button>
      <button aria-label="Очистить рисунок" className={tool} disabled={!lines.length} onClick={()=>{setRedo([...redo,lines]);onChange([]);setFull(false)}}><Trash2 size={17}/></button></div>
    </div>}
    {(open||lines.length>0)&&pad}
    {full&&<p role="status" className="text-xs">Лист заполнен. Отмените штрих или начните новую запись.</p>}
  </section>
}
