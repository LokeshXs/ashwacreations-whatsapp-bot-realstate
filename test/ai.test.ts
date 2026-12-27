import { inspect } from 'node:util'
import { afterEach, expect, test, vi } from 'vitest'
import { createAi } from '../src/ai.ts'

const ai = createAi({ provider: 'openai', model: 'gpt-6-luna', apiKey: 'test-key' })
const request = {
  instructions: 'OUR RULES',
  history: [
    { from: 'client' as const, text: 'Hi' },
    { from: 'bot' as const, text: 'Hello' },
    { from: 'client' as const, text: '2 BHK?' },
  ],
}

/** OpenAI's Responses API: https://platform.openai.com/docs/api-reference/responses */
function openAiAnswers(content: object, status = 200) {
  const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    Response.json(
      status === 200
        ? {
            id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: 'gpt-6-luna',
            output: [{ type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [content] }],
            usage: { input_tokens: 1, output_tokens: 1 },
          }
        : content,
      { status },
    ),
  )
  vi.stubGlobal('fetch', fetch)
  return () => JSON.parse(String(fetch.mock.calls[0]![1]!.body))
}

afterEach(() => vi.unstubAllGlobals())

test('our rules and the chat are sent separately, and OpenAI is told not to keep them', async () => {
  const sent = openAiAnswers({ type: 'output_text', text: 'Which area?', annotations: [] })

  expect(await ai(request)).toBe('Which area?')
  expect(sent()).toMatchObject({
    model: 'gpt-6-luna',
    store: false,
    input: [
      { role: 'developer', content: 'OUR RULES' },
      { role: 'user', content: [{ text: 'Hi' }] },
      { role: 'assistant' },
      { role: 'user', content: [{ text: '2 BHK?' }] },
    ],
  })
})

test('a message the model refuses is declined politely', async () => {
  openAiAnswers({ type: 'refusal', refusal: "I'm sorry, I can't assist with that." })
  expect(await ai(request)).toContain('I can only help with property questions')
})

test('an empty reply is an error', async () => {
  openAiAnswers({ type: 'output_text', text: ' ', annotations: [] })
  await expect(ai(request)).rejects.toThrow('no complete reply')
})

test('an error does not contain the chat', async () => {
  openAiAnswers({ error: { message: 'Rate limit reached', type: 'requests', code: 'rate_limit_exceeded' } }, 429)
  const error = await ai(request).catch((e: unknown) => e)
  expect(inspect(error, { depth: 9 })).toContain('Rate limit reached')
  expect(inspect(error, { depth: 9 })).not.toContain('2 BHK?')
})
