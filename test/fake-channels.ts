import { createHmac } from 'node:crypto'

export type Sent = { to: string; text: string; /** Telegram only. */ markup?: any }
/** 'rejected': the channel refuses it. 'lost': it is sent, but the connection drops before the answer.
 * 'gateway': it is sent, but a gateway answers with an error. */
export type SendFailure = 'rejected' | 'lost' | 'gateway'

export type FakeChannel = {
  name: 'telegram' | 'whatsapp'
  address: string
  env: Record<string, string>
  phoneOf(client: string): string | null
  fetch: typeof fetch
  sent: Sent[]
  /** The link decides what happens: "broken" is refused, "slow" never gets an answer, "drops" loses the connection every time and "drops-once" the first time, and "gateway" is sent but answered with an error. */
  photos: { to: string; link: string }[]
  /** The Clients who were shown that the Bot is typing, once for each time. Telegram only. */
  typing?: string[]
  failNextSend?: SendFailure
  /** The same, for messages to the Agent. */
  failNextAlert?: 'rejected'
  beforeAlert?: (text: string) => Promise<void>
  beforeSend?: () => Promise<void>
  /** Deliver messages the way the real channel does, redelivering until they are confirmed. */
  deliver(...messages: unknown[]): Promise<void>
  textMessage(client: string, id: number, text: string): unknown
  photoMessage(client: string, id: number): unknown
  /** A phone number shared by the Client, their own unless another owner is given. Telegram only. */
  contactMessage?(client: string, id: number, phone: string, owner?: string): unknown
  /** Events that aren't Client messages. */
  otherEvents(client: string): unknown[]
}

const AT = 1_790_000_000 // 2026-09-21T14:13:20Z

const WHATSAPP_NUMBER = '106540352242922'

const dropped = new Set<string>()
function dropConnection(link: string, to: string) {
  const again = dropped.has(link + to)
  dropped.add(link + to)
  if (link.includes('drops') && !(again && link.includes('drops-once'))) {
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) })
  }
}

const neverAnswers = (signal?: AbortSignal | null) =>
  new Promise<never>((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)))

const json = (body: unknown, status = 200) => Response.json(body, { status })

export const AGENT = '919700000001'

/** Bot API: https://core.telegram.org/bots/api */
export function fakeTelegram(): FakeChannel {
  let updateId = 500
  let queue: { update_id: number }[] = []
  const chat = (client: string) => ({ id: Number(client), type: 'private', first_name: 'Asha' })
  const from = (client: string) => ({ id: Number(client), is_bot: false, first_name: 'Asha', username: `User_${client}`, language_code: 'en' })
  const message = (client: string, id: number, content: object) => ({
    message: { message_id: id, from: from(client), chat: chat(client), date: AT, ...content },
  })

  const channel: FakeChannel = {
    name: 'telegram',
    address: '7000000001',
    env: { TELEGRAM_BOT_TOKEN: '7000000001:test-token' },
    phoneOf: () => null,
    sent: [],
    photos: [],
    typing: [],
    async deliver(...updates) {
      queue.push(...updates.map((update) => ({ update_id: ++updateId, ...(update as object) })))
      while (queue.length > 0) await new Promise((r) => setTimeout(r, 20))
    },
    textMessage: (client, id, text) => message(client, id, { text }),
    photoMessage: (client, id) =>
      message(client, id, { photo: [{ file_id: 'f', file_unique_id: 'u', width: 90, height: 90 }] }),
    contactMessage: (client, id, phone, owner = client) =>
      message(client, id, { contact: { phone_number: phone, first_name: 'Asha', user_id: Number(owner) } }),
    otherEvents: (client) => [
      { edited_message: { ...message(client, 900, { text: 'edited' }).message, edit_date: AT } },
      { my_chat_member: { chat: chat(client), from: from(client), date: AT } },
      message(client, 901, { pinned_message: { message_id: 1, date: 0, chat: chat(client) } }),
      {
        message: {
          message_id: 902, from: from(client), date: AT, text: 'hello group',
          chat: { id: -100200, type: 'supergroup', title: 'Flat hunters' },
        },
      },
    ],
    async fetch(url, init) {
      const method = String(url).split('/bot7000000001:test-token/')[1]
      const body = JSON.parse(String(init?.body ?? '{}'))
      if (method === 'getMe') return json({ ok: true, result: { id: 7000000001, is_bot: true, first_name: 'Bot' } })
      if (method === 'getUpdates') {
        const deadline = Date.now() + body.timeout * 1000
        queue = queue.filter((u) => u.update_id >= (body.offset ?? 0))
        while (queue.length === 0 && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 10))
          init?.signal?.throwIfAborted()
        }
        return json({ ok: true, result: queue })
      }
      if (method === 'sendChatAction' && body.action === 'typing') {
        channel.typing!.push(String(body.chat_id))
        return json({ ok: true, result: true })
      }
      if (method === 'sendPhoto') {
        if (body.photo.includes('broken')) {
          return json({ ok: false, error_code: 400, description: 'Bad Request: failed to get HTTP URL content' }, 400)
        }
        dropConnection(body.photo, String(body.chat_id))
        if (body.photo.includes('slow')) return neverAnswers(init?.signal)
        channel.photos.push({ to: String(body.chat_id), link: body.photo })
        if (body.photo.includes('gateway')) return new Response('Bad Gateway', { status: 502 })
        return json({ ok: true, result: { message_id: 200_000 + channel.photos.length, date: AT, chat: { id: body.chat_id, type: 'private' } } })
      }
      if (method === 'sendMessage') {
        const toAgent = String(body.chat_id) === AGENT
        if (toAgent) await channel.beforeAlert?.(body.text)
        else await channel.beforeSend?.()
        const failure = toAgent ? channel.failNextAlert : channel.failNextSend
        channel[toAgent ? 'failNextAlert' : 'failNextSend'] = undefined
        if (failure === 'rejected') return json({ ok: false, error_code: 429, description: 'Too Many Requests: retry after 1' }, 429)
        channel.sent.push({ to: String(body.chat_id), text: body.text, markup: body.reply_markup })
        if (failure === 'gateway') return new Response('Bad Gateway', { status: 502 })
      if (failure === 'lost') throw new TypeError('fetch failed', { cause: new Error('other side closed') })
        return json({ ok: true, result: { message_id: 100_000 + channel.sent.length, date: AT, chat: { id: body.chat_id, type: 'private' }, text: body.text } })
      }
      return json({ ok: false, error_code: 404, description: 'Not Found' }, 404)
    },
  }
  return channel
}

/** Cloud API: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components */
export function fakeWhatsApp(port: number) {
  const url = `http://127.0.0.1:${port}/webhook`
  const message = (client: string, id: number, content: object) => ({
    from: client, from_user_id: `IN.${client}`, id: `wamid.${client}.${id}`, timestamp: String(AT), ...content,
  })
  const body = (value: object, address = WHATSAPP_NUMBER) =>
    JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{
        id: '102290129340398',
        changes: [{
          field: 'messages',
          value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '15550783881', phone_number_id: address }, ...value },
        }],
      }],
    })
  const post = (payload: string, signature = sign(payload)) =>
    fetch(url, { method: 'POST', body: payload, headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature } })
  const sign = (payload: string) => `sha256=${createHmac('sha256', 'test-app-secret').update(payload).digest('hex')}`

  const channel = {
    name: 'whatsapp' as const,
    address: WHATSAPP_NUMBER,
    env: {
      WHATSAPP_ACCESS_TOKEN: 'test-access-token',
      WHATSAPP_APP_SECRET: 'test-app-secret',
      WHATSAPP_VERIFY_TOKEN: 'test-verify-token',
      PORT: String(port),
    },
    url, body, post,
    phoneOf: (client: string) => client,
    sent: [] as Sent[],
    photos: [] as FakeChannel['photos'],
    failNextSend: undefined as SendFailure | undefined,
    failNextAlert: undefined as 'rejected' | undefined,
    beforeSend: undefined as (() => Promise<void>) | undefined,
    async deliver(...items: unknown[]) {
      const isMessage = (item: any) => 'type' in item
      const payload = body({
        ...(items.some(isMessage) && { messages: items.filter(isMessage) }),
        ...(!items.every(isMessage) && { statuses: items.filter((item) => !isMessage(item)) }),
      })
      while ((await post(payload)).status !== 200) await new Promise((r) => setTimeout(r, 200))
    },
    textMessage: (client: string, id: number, text: string) => message(client, id, { type: 'text', text: { body: text } }),
    photoMessage: (client: string, id: number) =>
      message(client, id, { type: 'image', image: { mime_type: 'image/jpeg', sha256: 'x', id: '1003383421387256' } }),
    otherEvents: (client: string) => [
      { id: 'wamid.out', status: 'delivered', timestamp: String(AT), recipient_id: client, recipient_user_id: `IN.${client}` },
      message(client, 901, { type: 'reaction', reaction: { message_id: 'wamid.out', emoji: '👍' } }),
    ],
    async fetch(url: string | URL | Request, init?: RequestInit) {
      if (![channel.address, 'another-address'].some((address) => String(url).endsWith(`/${address}/messages`))) return json({ error: { message: 'Unknown path', code: 100 } }, 404)
      if (new Headers(init?.headers).get('authorization') !== 'Bearer test-access-token') return json({ error: { message: 'Bad token', code: 190 } }, 401)
      const request = JSON.parse(String(init?.body))
      const to = request.to ?? request.recipient
      if (request.type === 'image') {
        if (request.image.link.includes('broken')) return json({ error: { message: 'Media upload error', code: 131053 } }, 400)
        dropConnection(request.image.link, to)
        if (request.image.link.includes('slow')) return neverAnswers(init?.signal)
        channel.photos.push({ to, link: request.image.link })
        if (request.image.link.includes('gateway')) return new Response('Bad Gateway', { status: 502 })
        return json({ messaging_product: 'whatsapp', contacts: [{ input: to, wa_id: to }], messages: [{ id: `wamid.photo.${channel.photos.length}` }] })
      }
      if (to !== AGENT) await channel.beforeSend?.()
      const failure = to === AGENT ? channel.failNextAlert : channel.failNextSend
      channel[to === AGENT ? 'failNextAlert' : 'failNextSend'] = undefined
      if (failure === 'rejected') return json({ error: { message: 'Rate limit hit', code: 130429 } }, 429)
      channel.sent.push({ to, text: request.text.body })
      if (failure === 'gateway') return new Response('Bad Gateway', { status: 502 })
      if (failure === 'lost') throw new TypeError('fetch failed', { cause: new Error('other side closed') })
      return json({ messaging_product: 'whatsapp', contacts: [{ input: to, wa_id: to }], messages: [{ id: `wamid.reply.${channel.sent.length}` }] })
    },
  }
  return channel satisfies FakeChannel
}
