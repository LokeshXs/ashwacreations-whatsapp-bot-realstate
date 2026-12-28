import { setTimeout as sleep } from 'node:timers/promises'
import { PHOTO_TIMEOUT_MS, postJson, type Channel, type IncomingMessage } from './channel.ts'
import { logError } from './log.ts'

const POLL_SECONDS = 50
const RETRY_MS = 2000
const MAX_TEXT_LENGTH = 4096

/** What a Client can send besides text. Anything else, such as a pinned message, is a notice from Telegram. */
const OTHER_CONTENT = [
  'animation', 'audio', 'checklist', 'contact', 'dice', 'document', 'location', 'paid_media', 'photo', 'poll',
  'sticker', 'story', 'venue', 'video', 'video_note', 'voice',
]

export function telegram({ botToken }: { botToken: string }, fetch: typeof globalThis.fetch): Channel {
  const call = async (method: string, body: object, signal?: AbortSignal) =>
    (await postJson(fetch, `https://api.telegram.org/bot${botToken}/${method}`, body, { signal })).result
  const stopping = new AbortController()
  let polling: Promise<void> | undefined

  return {
    name: 'telegram',

    async start(receive) {
      const address = String((await call('getMe', {})).id)
      const poll = async () => {
        let offset: number | undefined
        while (!stopping.signal.aborted) {
          try {
            const updates = await call(
              'getUpdates',
              { offset, timeout: POLL_SECONDS, allowed_updates: ['message'] },
              AbortSignal.any([stopping.signal, AbortSignal.timeout((POLL_SECONDS + 10) * 1000)]),
            )
            for (const update of updates) {
              const message = parseUpdate(update, address)
              if (message) await receive(message)
              // Asking for later updates is what confirms this one, so only move on once it is saved.
              offset = update.update_id + 1
            }
          } catch (error) {
            if (stopping.signal.aborted) return
            logError('Fetching Telegram messages failed, trying again:', error)
            await sleep(RETRY_MS, undefined, { signal: stopping.signal }).catch(() => {})
          }
        }
      }
      polling = poll()
    },

    async stop() {
      stopping.abort()
      await polling
    },

    async send(from, to, text) {
      const sent = await call('sendMessage', { chat_id: to.channelClientId, text: text.slice(0, MAX_TEXT_LENGTH) })
      return channelMessageId(from, sent.message_id)
    },

    async sendPhoto(_from, to, link) {
      await call('sendPhoto', { chat_id: to.channelClientId, photo: link }, AbortSignal.timeout(PHOTO_TIMEOUT_MS))
    },

    async showTyping(to) {
      await call('sendChatAction', { chat_id: to.channelClientId, action: 'typing' })
    },
  }
}

/** Telegram numbers messages within a chat, so another bot could reuse the number for the same Client. */
const channelMessageId = (address: string, id: number) => `${address}:${id}`

function parseUpdate({ message }: any, address: string): IncomingMessage | undefined {
  if (message?.chat.type !== 'private') return
  if (message.text === undefined && !OTHER_CONTENT.some((kind) => kind in message)) return
  return {
    address,
    channelClientId: String(message.chat.id),
    phone: null,
    channelMessageId: channelMessageId(address, message.message_id),
    text: message.text ?? null,
    at: new Date(message.date * 1000),
  }
}
