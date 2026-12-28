import { createHmac, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import express from 'express'
import { PHOTO_TIMEOUT_MS, postJson, type Channel, type IncomingMessage, type Recipient } from './channel.ts'
import type { ChannelConfig } from './config.ts'
import { logError } from './log.ts'

const GRAPH_URL = 'https://graph.facebook.com/v27.0'
const MAX_TEXT_LENGTH = 4096

/** What a Client can send. Other types, such as reactions and number changes, need no reply. */
const CLIENT_MESSAGE_TYPES = [
  'text', 'audio', 'button', 'contacts', 'document', 'image', 'interactive', 'location', 'order', 'sticker',
  'unsupported', 'video',
]

type WhatsAppConfig = Extract<ChannelConfig, { name: 'whatsapp' }>

export function whatsapp(config: WhatsAppConfig, fetch: typeof globalThis.fetch): Channel {
  let server: Server | undefined
  const sendMessage = async (from: string, to: Recipient, content: object, signal?: AbortSignal) => {
    const answer = await postJson(
      fetch,
      `${GRAPH_URL}/${from}/messages`,
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...(to.phone ? { to: to.phone } : { recipient: to.channelClientId }),
        ...content,
      },
      { headers: { authorization: `Bearer ${config.accessToken}` }, signal },
    )
    return answer.messages[0].id
  }

  return {
    name: 'whatsapp',

    async start(receive) {
      const app = express()

      app.get('/webhook', (req, res) => {
        if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === config.verifyToken) {
          res.type('text/plain').send(String(req.query['hub.challenge']))
        } else {
          res.sendStatus(403)
        }
      })

      // The signature covers the exact bytes Meta sent, so the body is parsed only after checking it.
      app.post('/webhook', express.raw({ type: '*/*', limit: '5mb' }), async (req, res) => {
        if (!Buffer.isBuffer(req.body) || !validSignature(req.body, req.get('x-hub-signature-256'), config.appSecret)) {
          res.sendStatus(401)
          return
        }
        try {
          for (const message of parseWebhook(JSON.parse(req.body.toString()))) await receive(message)
          res.sendStatus(200)
        } catch (error) {
          logError('Saving a WhatsApp message failed, Meta will deliver it again:', error)
          res.sendStatus(500)
        }
      })

      server = app.listen(config.port)
      await once(server, 'listening')
    },

    async stop() {
      if (!server) return
      server.close()
      server.closeIdleConnections()
      await once(server, 'close')
    },

    send: (from, to, text) => sendMessage(from, to, { type: 'text', text: { body: text.slice(0, MAX_TEXT_LENGTH) } }),

    async sendPhoto(from, to, link) {
      await sendMessage(from, to, { type: 'image', image: { link } }, AbortSignal.timeout(PHOTO_TIMEOUT_MS))
    },
  }
}

function validSignature(body: Buffer, header: string | undefined, appSecret: string) {
  const expected = Buffer.from(`sha256=${createHmac('sha256', appSecret).update(body).digest('hex')}`)
  const actual = Buffer.from(header ?? '')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function parseWebhook(body: any): IncomingMessage[] {
  return (body.entry ?? [])
    .flatMap((entry: any) => entry.changes ?? [])
    .filter((change: any) => change.field === 'messages')
    .flatMap(({ value }: any) =>
      (value.messages ?? [])
        .filter((message: any) => CLIENT_MESSAGE_TYPES.includes(message.type))
        .map((message: any) => ({
          address: value.metadata.phone_number_id,
          // `from` is the phone number, which is missing for a Client who hides it.
          channelClientId: message.from_user_id ?? message.from,
          phone: message.from ?? null,
          channelMessageId: message.id,
          text: message.text?.body ?? null,
          at: new Date(Number(message.timestamp) * 1000),
        })),
    )
}
