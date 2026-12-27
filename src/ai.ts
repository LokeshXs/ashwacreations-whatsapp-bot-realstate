import { createAnthropic } from '@ai-sdk/anthropic'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText } from 'ai'
import type { AiConfig } from './config.ts'

const DECLINE =
  'Sorry, I can only help with property questions. / Maaf kijiye, main sirf property ke sawaalon mein madad kar sakta hoon.'

export type ChatMessage = { from: 'client' | 'bot'; text: string }

export type AiRequest = {
  /** Our rules. Nothing a Client writes may go here. */
  instructions: string
  /** Oldest first, ending with the message to answer. */
  history: ChatMessage[]
}

/** Returns the reply, or throws if there isn't a usable one. */
export type Ai = (request: AiRequest) => Promise<string>

export function createAi({ provider, model, apiKey }: AiConfig): Ai {
  const languageModel = provider === 'openai' ? createOpenAI({ apiKey })(model) : createAnthropic({ apiKey })(model)

  return async ({ instructions, history }) => {
    const { text, finishReason } = await generateText({
      model: languageModel,
      instructions,
      messages: history.map(({ from, text }) => ({ role: from === 'client' ? 'user' : 'assistant', content: text })),
      providerOptions: { openai: { store: false } }, // or OpenAI keeps a copy of the chat
      timeout: 30_000,
      maxRetries: 0, // the job is retried instead
    }).catch((error: Error) => {
      // The original error holds the whole chat, which must not reach the logs.
      throw new Error(`The AI call failed: ${error.message}`)
    })
    // The provider refused the message. Trying again would only be refused again.
    if (finishReason === 'content-filter') return DECLINE
    if (finishReason !== 'stop' || !text.trim()) throw new Error(`The AI gave no complete reply: ${finishReason}`)
    return text
  }
}
