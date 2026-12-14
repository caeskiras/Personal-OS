// Private-chat launcher and opt-in meeting alerts. This role cannot read workspaces.
const app = 'https://caeskiras.github.io/Personal-OS/app/'
const hook = 'https://mufkxhjbcmudjfhgofpu.supabase.co/functions/v1/pos-bot'
const encoder = new TextEncoder()
const hex = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),
  b=>b.toString(16).padStart(2,'0')).join('')

const menus = {
  start: ['Персональное меню', 'home', 'Сегодня'],
  today: ['План на сегодня', 'home', 'Сегодня'],
  meeting: ['Записать встречу', 'meeting', 'Новая встреча'],
  meetings: ['Предстоящие встречи', 'meetings', 'Мои встречи'],
  link: ['Создать ссылку на встречу', 'link', 'Ссылка на встречу'],
  shared: ['Приглашения и общие задачи', 'shared', 'Общие задачи'],
  reminders: ['Напоминания о задачах и привычках', 'reminders', 'Напоминания'],
  calendar: ['Календарь', 'calendar', 'Календарь'],
  tasks: ['Открыть задачи', 'tasks', 'Задачи'],
  habits: ['Трекер привычек', 'habits', 'Привычки'],
  focus: ['Таймер фокуса', 'focus', 'Фокус'],
  journal: ['Личный дневник', 'journal', 'Дневник'],
  finance: ['Доходы и расходы', 'finance', 'Финансы'],
  analytics: ['Посмотреть прогресс', 'analytics', 'Аналитика'],
  modules: ['Все разделы', 'modules', 'Все разделы'],
  settings: ['Настройки и безопасность', 'settings', 'Настройки'],
  alerts: ['Разрешить уведомления', 'meetings', 'Мои встречи'],
  stop: ['Остановить напоминания', 'settings', 'Настройки'],
  help: ['Как пользоваться ботом', 'modules', 'Все разделы'],
}
export const commands = Object.entries(menus).map(([command,[description]])=>({command,description}))
const labels = {
  today:'Открыть план на сегодня', tasks:'☑️ Задачи', calendar:'🗓 Календарь',
  meeting:'＋ Встреча', meetings:'Мои встречи', focus:'⏱ Фокус', habits:'🌱 Привычки',
  modules:'Все разделы', settings:'Настройки',
}
const button = command => ({
  text:labels[command] || menus[command][2],
  ...(command==='today' ? {style:'primary'} : {}),
  web_app:{url:app+'?view='+menus[command][1]},
})
const shortcuts = [['today'],['tasks','calendar'],['meeting','meetings'],['link','shared'],['habits','focus'],['modules','settings']]

export function reply(update) {
  const msg = update?.message
  if (msg?.chat?.type !== 'private' || msg.from?.is_bot || !Number.isSafeInteger(msg.from?.id) ||
    msg.from.id < 1 || msg.from.id !== msg.chat.id || !Number.isSafeInteger(update.update_id)) return null
  const match = msg.text?.match(/^\/([a-z]+)(?:@personalos_posbot)?(?:\s|$)/i)
  const name = match?.[1].toLowerCase()
  if (!name || !Object.hasOwn(menus,name)) return null
  const deep = name==='start' && msg.text.match(/^\/start\s+((?:book|task)_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/)
  if (deep) {
    const booking=deep[1].startsWith('book_')
    return {name:'invite',message:{chat_id:msg.chat.id,
      text:booking?'Проверьте время встречи и подтвердите запись.':'Откройте приглашение и решите, принять ли задачу.',
      reply_markup:{inline_keyboard:[[{text:booking?'Выбрать встречу':'Посмотреть задачу',web_app:{url:app+'?view='+deep[1]}}]]}}}
  }
  const messages = {
    link:'<b>Одноразовая ссылка</b>\nВыберите время в приложении или отправьте команду по Москве в формате <code>/link ДД.ММ.ГГГГ ЧЧ:ММ 30</code>. Последнее число — длительность в минутах.',
    shared:'<b>Совместные задачи</b>\nВведите @username в приложении. Общая задача появится у обоих после принятия.',
    reminders:'<b>Уведомления</b>\nНажмите колокольчик в задаче, чтобы выбрать дату и время. О невыполненных привычках напомню в 12:00 и 18:00 по вашему времени. Отключить каждую категорию можно в настройках. /stop отключает доставку, /alerts включает её.',
    start: '<b>С чего начнём?</b>\nОткройте план на сегодня или добавьте встречу. В календаре можно выбрать, за сколько минут напомнить о ней.',
    help: '<b>С чего начать</b>\n/link — ссылка для записи\n/shared — совместные задачи\n/reminders — напоминания\n/meeting — создать встречу и выбрать напоминание\n/meetings — посмотреть или отменить встречу\n/alerts — снова разрешить уведомления\n/stop — отключить их\n\nВводите личные данные только в приложении. Бот не просит код входа, пароль или токен.',
    meeting: '<b>Новая встреча</b>\nВыберите дату, время и напоминание. Контакты заполнять необязательно. Гостю ничего не отправится.',
    alerts: '<b>Уведомления разрешены</b>\nВключены уведомления о встречах, задачах и привычках. Отключить все напоминания можно командой /stop.',
    stop: '<b>Уведомления отключены</b>\nВаши записи сохранены. Чтобы снова получать напоминания, отправьте /alerts.',
    settings: '<b>Настройки</b>\nЗдесь можно скачать копию записей и завершить сеансы Personal OS.',
  }
  const main = ['start','help'].includes(name)
  const rows = main ? shortcuts : [[name],['today','modules'].filter(k=>k!==name)].filter(row=>row.length)
  return { name, slot:name==='link' ? parseSlot(msg.text) : null, message:{chat_id:msg.chat.id,parse_mode:'HTML',
    text:messages[name] || '<b>'+menus[name][2]+'</b>\nЗаписи откроются в Personal OS.',
    reply_markup:{inline_keyboard:rows.map(row=>row.map(button))} } }
}

// Keep the menu usable if Telegram cannot retrieve the public illustration.
export async function sendReply(api, {name,message}) {
  if (name==='start') {
    const {text,...options}=message
    try {
      return await api('sendAnimation',{...options,animation:app+'welcome.gif',caption:text})
    } catch (error) {
      if (error.code!==400) throw error
    }
    try {
      return await api('sendPhoto',{...options,photo:app+'welcome.jpg',caption:text})
    } catch (error) {
      if (error.code!==400) throw error
    }
  }
  return api('sendMessage',message)
}

export function parseSlot(text) {
  const match = text.trim().match(/^\/link(?:@personalos_posbot)?\s+(\d\d)\.(\d\d)\.(\d{4})\s+([01]\d|2[0-3]):([0-5]\d)(?:\s+(15|30|45|60|90|120))?$/i)
  if (!match) return null
  const [,day,month,year,hour,minute,length] = match
  const local = year+'-'+month+'-'+day+'T'+hour+':'+minute
  const stamp=Date.parse(local+'+03:00')
  if (!Number.isFinite(stamp) || new Date(stamp+10800000).toISOString().slice(0,16)!==local) return null
  return {starts:new Date(stamp).toISOString(),minutes:Number(length||30),label:day+'.'+month+'.'+year+' '+hour+':'+minute+' МСК'}
}

const alerts = {
  task:['⏰ Пора вернуться к задаче.', 'tasks'],
  habit:['🌱 На сегодня остались привычки. Откройте список, чтобы отметить выполненные.', 'habits'],
  invite:['Вам предложили совместную задачу. Проверьте приглашение.', 'shared'],
  accepted:['Приглашение к задаче принято.', 'shared'],
  closed:['Совместная задача закрыта или приглашение отклонено.', 'shared'],
  confirmed:['Вы записаны на встречу. Время и детали доступны в календаре.', 'meetings'],
  booked:['Гость подтвердил запись на встречу.', 'meetings'],
  cancelled:['Встреча по ссылке отменена.', 'meetings'],
}

export function reminder(row, now=Date.now()) {
  const [kind,event] = (row.meeting_id||'').split(':')
  const alert = alerts[kind==='event'?event:kind]
  if (Array.isArray(alert)) {
    const target=button(alert[1])
    if ((kind==='task'||(kind==='habit' && !event?.startsWith('daily-'))) && /^[a-z0-9-]{1,80}$/i.test(event)) {
      target.web_app.url=app+'?view='+(kind==='task'?'alarm_':'habit_')+event
    }
    const item = row.meeting_id.split(':')[2]
    if (kind==='event' && /^[a-f0-9-]{36}$/.test(item) && ['invite','accepted','confirmed','booked'].includes(event)) {
      target.web_app.url=app+'?view='+(['invite','accepted'].includes(event)?'task_':'book_')+item
    }
    return {chat_id:row.telegram_id,text:alert[0],reply_markup:{inline_keyboard:[[target]]}}
  }
  const minutes = Math.ceil((new Date(row.starts).getTime()-now)/60000)
  if (!(minutes>0 && minutes<=60)) return null
  return {chat_id:row.telegram_id,text:'⏰ Встреча через '+minutes+' мин. Подробности в календаре.',
    reply_markup:{inline_keyboard:[[button('meetings')]]}}
}

async function setup(api, secret, preservePhoto) {
  if ((await api('getMe')).id !== 9253320779) throw Error()
  const previous = await api('getWebhookInfo')
  if (previous.url && previous.url !== hook) throw Error('different_hook')
  await api('setMyCommands',{commands,scope:{type:'all_private_chats'}})
  await api('setMyShortDescription',{short_description:'Задачи, встречи, привычки и дневник. Откройте Personal OS, чтобы спланировать день.'})
  await api('setMyDescription',{description:'Планируйте день в Personal OS. Создавайте задачи и встречи, получайте напоминания и отслеживайте привычки.\n\nНажмите «Старт», чтобы выбрать раздел. Вводите личные данные только внутри мини-приложения.'})
  await api('setWebhook',{url:hook,secret_token:secret,allowed_updates:['message'],max_connections:5})
  const active = await api('getWebhookInfo')
  if (active.url !== hook) throw Error()
  const actual = await api('getMyCommands',{scope:{type:'all_private_chats'}})
  if (actual.length !== commands.length) throw Error()
  if (preservePhoto) return true
  try {
    const image = await fetch(app+'avatar.jpg',{redirect:'error',signal:AbortSignal.timeout(6000)})
    if (!image.ok || !image.headers.get('content-type')?.includes('image/jpeg')) throw Error()
    const form = new FormData()
    form.set('photo',JSON.stringify({type:'static',photo:'attach://avatar'}))
    form.set('avatar',await image.blob(),'avatar.jpg')
    await api('setMyProfilePhoto',form)
    return true
  } catch { return false }
}

export function botHandler(sql, token, send) {
  const db = callback => sql.begin(async tx => {
    await tx`set local role pos_bot_runtime`
    return callback(tx)
  })
  const api = send || (async (method, body={}) => {
    const multi = body instanceof FormData
    const response = await fetch('https://api.telegram.org/bot'+token+'/'+method, {
      method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
      headers:multi ? {} : {'Content-Type':'application/json'},body:multi ? body : JSON.stringify(body),
    })
    const data = await response.json()
    if (!data.ok) throw Object.assign(Error('telegram'),{code:data.error_code})
    return data.result
  })
  const tick = async nonce => {
    const ticket = await db(tx=>tx`delete from personal_os_mini.ticks
      where nonce=${nonce} and created_at > now()-interval '3 minutes' returning 1`)
    if (!ticket.length) return 403
    if (!token || !token.startsWith('9253320779:')) {
      await db(tx=>tx`update personal_os_mini.bot_state set status='waiting',last_tick=now()`)
      return 204
    }
    const version = await hex('config-2:'+token)
    const [state] = await db(tx=>tx`select version,status from personal_os_mini.bot_state`)
    if (state.version!==version || !['ready','no_avatar'].includes(state.status)) {
      let status
      try { status = await setup(api,await hex('webhook:'+token),state.status==='ready') ? 'ready' : 'no_avatar' }
      catch (e) { status = e.message==='different_hook' ? 'different_hook' : 'setup_failed' }
      await db(tx=>tx`update personal_os_mini.bot_state set version=${version},status=${status},last_tick=now()`)
      if (!['ready','no_avatar'].includes(status)) return 204
    }
    await db(async tx=>{
      await tx`delete from personal_os_mini.bot_updates where seen_at < now()-interval '2 days'`
      await tx`with next as (
        select telegram_id,meeting_id,personal_os_mini.next_habit(repeat_rule,now()) as alarm
        from personal_os_mini.reminders where repeat_rule is not null and (sent or starts<=now()))
        update personal_os_mini.reminders r set sent=false,attempts=0,lease_until=null,due=n.alarm,starts=n.alarm+interval '1 hour'
        from next n where n.telegram_id=r.telegram_id and n.meeting_id=r.meeting_id and n.alarm is not null`
      await tx`delete from personal_os_mini.reminders where starts <= now() and repeat_rule is null`
      await tx`update personal_os_mini.bot_state set last_tick=now()`
    })
    // Claim a scheduled occurrence once, before making the external request.
    // Timeouts and lost acknowledgements are ambiguous: never replay them.
    const due = await db(tx=>tx`with batch as (
        select telegram_id,meeting_id from personal_os_mini.reminders r where not sent and attempts=0
        and due<=now() and starts>now() and not exists
          (select 1 from personal_os_mini.muted m where m.telegram_id=r.telegram_id)
        order by due limit 15 for update skip locked)
      update personal_os_mini.reminders r set lease_until=null,attempts=1
        from batch where r.telegram_id=batch.telegram_id and r.meeting_id=batch.meeting_id
        returning r.telegram_id::text,r.meeting_id,r.starts,extract(epoch from r.due)::text as occurrence`)
    await Promise.all(due.map(async row=>{
      const msg = reminder(row)
      if (!msg) return
      try { await api('sendMessage',msg) }
      catch (error) {
        console.warn('pos-bot: unconfirmed notification',Number.isInteger(error?.code)?error.code:'unknown')
        return
      }
      await db(tx=>tx`update personal_os_mini.reminders set sent=true,lease_until=null
        where telegram_id=${row.telegram_id} and meeting_id=${row.meeting_id}
          and attempts=1 and extract(epoch from due)=${row.occurrence}::numeric`)
    }))
    return 204
  }
  const result = status => new Response(null,{status})
  return async request => {
    if (request.method!=='POST' || !request.headers.get('content-type')?.startsWith('application/json')) return result(400)
    if (Number(request.headers.get('content-length'))>65536) return result(413)
    try {
      const provided = request.headers.get('x-telegram-bot-api-secret-token')
      if (provided && (!token || provided!==await hex('webhook:'+token))) return result(403)
      const input = await request.json()
      if (!provided) {
        if (typeof input.tick !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.tick)) return result(403)
        return result(await tick(input.tick))
      }
      const action = reply(input)
      if (!action) return result(204)
      const accepted = await db(async tx=>{
        const rows = await tx`insert into personal_os_mini.bot_updates(update_id) values (${input.update_id})
          on conflict do nothing returning 1`
        if (!rows.length) return false
        const id = action.message.chat_id
        const username=input.message.from.username
        const tag=typeof username==='string' && /^[a-z0-9_]{4,32}$/i.test(username) ? username.toLowerCase() : null
        await tx`select set_config('pos.account',${String(id)},true)`
        await tx`select personal_os_mini.register_chat(${tag})`
        if (action.slot) {
          const {starts,minutes,label}=action.slot
          const [row]=await tx`select personal_os_mini.new_slot(${starts},${minutes}) as key`
          action.message.text=row.key
            ? '<b>'+label+' · '+minutes+' мин</b>\nОтправьте ссылку одному гостю. Записаться сможет первый подтвердивший.\nhttps://t.me/personalos_posbot?start=book_'+row.key
            : 'Время занято или недоступно. Выберите свободное время в ближайшие 12 месяцев.'
          action.message.link_preview_options={is_disabled:true}
          action.message.reply_markup={inline_keyboard:[[button('meetings')]]}
        }
        if (action.name==='stop') await tx`insert into personal_os_mini.muted values (${id}) on conflict do nothing`
        if (action.name==='alerts') await tx`delete from personal_os_mini.muted where telegram_id=${id}`
        return true
      })
      if (accepted) {
        try { await sendReply(api,action) }
        catch {
          await db(tx=>tx`delete from personal_os_mini.bot_updates where update_id=${input.update_id}`)
          return result(503)
        }
      }
      return result(204)
    } catch { return result(503) }
  }
}

if (typeof Deno !== 'undefined') {
  const {default: postgres} = await import('npm:postgres@3.4.7')
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL'),{prepare:false,max:2,idle_timeout:15,connect_timeout:8})
  Deno.serve(botHandler(sql,Deno.env.get('PERSONAL_OS_BOT_TOKEN')?.trim()))
}
