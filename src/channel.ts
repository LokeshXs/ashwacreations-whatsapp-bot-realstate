export type IncomingMessage = {
  /** The Telegram bot or WhatsApp number that received it. */
  address: string
  /** The channel's own ID for the Client. */
  channelClientId: string
  phone: string | null
  /** Their public name on Telegram, if they have one. */
  username?: string | null
  channelMessageId: string
  /** Null when the Client sent something other than text. */
  text: string | null
  at: Date
}

/** Must throw if the message could not be saved, so that the channel delivers it again. */
export type Receive = (message: IncomingMessage) => Promise<void>

export type Recipient = { channelClientId: string; phone: string | null }

/** On a channel that doesn't give us the Client's phone number: a button to share it, shown until it is removed. */
export type PhoneButton = 'show' | 'remove'

export type Channel = {
  name: 'telegram' | 'whatsapp'
  start(receive: Receive): Promise<void>
  stop(): Promise<void>
  /** Returns the channel's ID for the sent message. Throws NotSentError only if it certainly wasn't sent. */
  send(from: string, to: Recipient, text: string, phoneButton?: PhoneButton): Promise<string>
  hasPhoneButton?: true
  /** The channel fetches the photo from the link itself. Throws like `send`. */
  sendPhoto(from: string, to: Recipient, link: string): Promise<void>
  /** Shows the Client that the Bot is typing, for about 5 seconds or until a message is sent. */
  showTyping?(to: { channelClientId: string }): Promise<void>
}

/** Short, as one slow link holds up the other photos and the Client's next reply. */
export const PHOTO_TIMEOUT_MS = 5000

export class NotSentError extends Error {}
class NotConnectedError extends NotSentError {}

/** The connection couldn't be made, or dropped before the answer. `fetch` throws a TypeError for the second. */
export const isConnectionLost = (error: unknown) => error instanceof NotConnectedError || error instanceof TypeError

const NEVER_CONNECTED = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']

/** POSTs JSON and returns the parsed answer. */
export async function postJson(
  fetch: typeof globalThis.fetch,
  url: string,
  body: object,
  { headers, signal = AbortSignal.timeout(15_000) }: { headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<any> {
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    const code = ((error as Error).cause as { code?: string } | undefined)?.code
    if (code && NEVER_CONNECTED.includes(code)) throw new NotConnectedError(`Could not connect: ${code}`)
    throw error
  }
  // A 5xx can come from a gateway after the message was accepted, so it doesn't prove anything.
  if (response.status >= 500) throw new Error(`HTTP ${response.status}`)
  if (!response.ok) throw new NotSentError(`HTTP ${response.status}: ${await response.text()}`)
  return response.json()
}
