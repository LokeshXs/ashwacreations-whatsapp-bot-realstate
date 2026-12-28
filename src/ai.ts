import { createAnthropic } from '@ai-sdk/anthropic'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText, isStepCount, tool, type ToolSet } from 'ai'
import type { z } from 'zod'
import type { AiConfig } from './config.ts'

const DECLINE =
  'Sorry, I can only help with property questions. / Maaf kijiye, main sirf property ke sawaalon mein madad kar sakta hoon.'

/** The AI must reply by the last of these: each is one answer from it, either tools to use or the reply. */
const MAX_STEPS = 6

export type ChatMessage = { from: 'client' | 'bot'; text: string }

/** Something the AI can use while it works on a reply. */
export type AiTool = {
  description: string
  /** Checked before `run`, as the input comes from the AI. */
  input: z.ZodType
  /** Returns what to tell the AI. If it throws, there is no reply. */
  run(input: any): Promise<unknown>
}

export type AiRequest = {
  /** Our rules. Nothing a Client writes may go here. */
  instructions: string
  /** Oldest first, ending with the message to answer. */
  history: ChatMessage[]
  tools: Record<string, AiTool>
  /** What we have saved about the Client. It's kept out of the instructions, as it comes from them. */
  aboutClient?: string
}

/** Returns the reply, or throws if there isn't a usable one. */
export type Ai = (request: AiRequest) => Promise<string>

export function createAi({ provider, model, apiKey }: AiConfig): Ai {
  const languageModel = provider === 'openai' ? createOpenAI({ apiKey })(model) : createAnthropic({ apiKey })(model)

  return async ({ instructions, history, tools, aboutClient }) => {
    const failures: unknown[] = []
    const { text, finishReason } = await generateText({
      model: languageModel,
      instructions,
      messages: [
        ...(aboutClient ? [{ role: 'user' as const, content: `(Saved from earlier messages of this client: ${aboutClient})` }] : []),
        ...history.map(({ from, text }) => ({ role: from === 'client' ? ('user' as const) : ('assistant' as const), content: text })),
      ],
      tools: Object.fromEntries(
        Object.entries(tools).map(([name, { description, input, run }]) => {
          const execute = (value: unknown) =>
            run(value).catch((error: unknown) => {
              failures.push(error)
              throw error
            })
          return [name, tool({ description, inputSchema: input, strict: true, execute })]
        }),
      ) as ToolSet,
      stopWhen: [isStepCount(MAX_STEPS), () => failures.length > 0],
      prepareStep: ({ stepNumber }) => (stepNumber === MAX_STEPS - 1 ? { toolChoice: 'none' } : {}),
      providerOptions: { openai: { store: false } }, // or OpenAI keeps a copy of the chat
      timeout: 30_000,
      maxRetries: 0, // the job is retried instead
    }).catch((error: Error) => {
      // The original error holds the whole chat, which must not reach the logs.
      throw new Error(`The AI call failed: ${error.message}`)
    })
    if (failures.length > 0) throw failures[0]
    // The provider refused the message. Trying again would only be refused again.
    if (finishReason === 'content-filter') return DECLINE
    if (finishReason !== 'stop' || !text.trim()) throw new Error(`The AI gave no complete reply: ${finishReason}`)
    return text
  }
}
