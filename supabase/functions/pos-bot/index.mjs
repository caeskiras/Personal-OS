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
  calendar: ['Календарь', 'calendar', 'Календарь'],
  tasks: ['Открыть задачи', 'tasks', 'Задачи'],
  habits: ['Трекер привычек', 'habits', 'Привычки'],
  focus: ['Таймер фокуса', 'focus', 'Фокус'],
  journal: ['Личный дневник', 'journal', 'Дневник'],
  finance: ['Доходы и расходы', 'finance', 'Финансы'],
  analytics: ['Посмотреть прогресс', 'analytics', 'Аналитика'],
  modules: ['Все разделы', 'modules', 'Все разделы'],
  settings: ['Настройки и безопасность', 'settings', 'Настройки'],
  alerts: ['Разрешить напоминания о встречах', 'meetings', 'Мои встречи'],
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
const shortcuts = [['today'],['tasks','calendar'],['meeting','meetings'],['habits','focus'],['modules','settings']]

export function reply(update) {
  const msg = update?.message
  if (msg?.chat?.type !== 'private' || msg.from?.is_bot || !Number.isSafeInteger(msg.from?.id) ||
    msg.from.id < 1 || msg.from.id !== msg.chat.id || !Number.isSafeInteger(update.update_id)) return null
  const match = msg.text?.match(/^\/([a-z]+)(?:@personalos_posbot)?(?:\s|$)/i)
  const name = match?.[1].toLowerCase()
  if (!name || !Object.hasOwn(menus,name)) return null
  const messages = {
    start: '<b>С чего начнём?</b>\nОткройте план на сегодня или добавьте встречу. В календаре можно выбрать, за сколько минут напомнить о ней.',
    help: '<b>С чего начать</b>\n/meeting — создать встречу и выбрать напоминание\n/meetings — посмотреть или отменить встречу\n/alerts — снова разрешить уведомления\n/stop — отключить их\n\nВводите личные данные только в приложении. Бот не просит код входа, пароль или токен.',
    meeting: '<b>Новая встреча</b>\nВыберите дату, время и напоминание. Контакты заполнять необязательно. Гостю ничего не отправится.',
    alerts: '<b>Уведомления разрешены</b>\nВыберите время напоминания при создании встречи. Отключить все напоминания можно командой /stop.',
    stop: '<b>Уведомления отключены</b>\nВстречи остались в календаре. Чтобы снова получать напоминания, отправьте /alerts.',
    settings: '<b>Настройки</b>\nЗдесь можно скачать копию записей и завершить сеансы Personal OS.',
  }
  const main = ['start','help'].includes(name)
  const rows = main ? shortcuts : [[name],['today','modules'].filter(k=>k!==name)].filter(row=>row.length)
  return { name, message:{chat_id:msg.chat.id,parse_mode:'HTML',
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

export function reminder(row, now=Date.now()) {
  const minutes = Math.ceil((new Date(row.starts).getTime()-now)/60000)
  if (!(minutes>0 && minutes<=60)) return null
  return {chat_id:row.telegram_id,text:'⏰ Встреча через '+minutes+' мин. Подробности в календаре.',
    reply_markup:{inline_keyboard:[[button('meetings')]]}}
}

async function setup(api, secret) {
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
    const version = await hex('config-1:'+token)
    const [state] = await db(tx=>tx`select version,status from personal_os_mini.bot_state`)
    if (state.version!==version || !['ready','no_avatar'].includes(state.status)) {
      let status
      try { status = await setup(api,await hex('webhook:'+token)) ? 'ready' : 'no_avatar' }
      catch (e) { status = e.message==='different_hook' ? 'different_hook' : 'setup_failed' }
      await db(tx=>tx`update personal_os_mini.bot_state set version=${version},status=${status},last_tick=now()`)
      if (!['ready','no_avatar'].includes(status)) return 204
    }
    await db(async tx=>{
      await tx`delete from personal_os_mini.bot_updates where seen_at < now()-interval '2 days'`
      await tx`delete from personal_os_mini.reminders where starts <= now()`
      await tx`update personal_os_mini.bot_state set last_tick=now()`
    })
    const due = await db(tx=>tx`with batch as (
        select telegram_id,meeting_id from personal_os_mini.reminders r where not sent and attempts<3
        and due<=now() and starts>now() and not exists
          (select 1 from personal_os_mini.muted m where m.telegram_id=r.telegram_id)
        order by due limit 15 for update skip locked)
      update personal_os_mini.reminders r set sent=true,attempts=attempts+1
        from batch where r.telegram_id=batch.telegram_id and r.meeting_id=batch.meeting_id
        returning r.telegram_id::text,r.meeting_id,r.starts`)
    await Promise.all(due.map(async row=>{
      const msg = reminder(row)
      if (!msg) return
      try { await api('sendMessage',msg) }
      catch {
        await db(tx=>tx`update personal_os_mini.reminders set sent=false where telegram_id=${row.telegram_id}
          and meeting_id=${row.meeting_id} and starts=${row.starts}`)
      }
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
