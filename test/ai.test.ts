import { inspect } from 'node:util'
import { afterEach, expect, test, vi } from 'vitest'
import { z } from 'zod'
import { createAi } from '../src/ai.ts'

const ai = createAi({ provider: 'openai', model: 'gpt-6-luna', apiKey: 'test-key' })
const request = {
  instructions: 'OUR RULES',
  history: [
    { from: 'client' as const, text: 'Hi' },
    { from: 'bot' as const, text: 'Hello' },
    { from: 'client' as const, text: '2 BHK?' },
  ],
  tools: {},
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

/** Answers with a tool call for each of these inputs, then with a reply. Returns what we sent each time. */
function openAiUsesTool(...inputs: object[]) {
  const sent: any[] = []
  vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)))
    const input = sent.at(-1).tool_choice === 'none' ? undefined : inputs[sent.length - 1]
    const id = sent.length
    return Response.json({
      id: `resp_${id}`, object: 'response', created_at: 1, status: 'completed', model: 'gpt-6-luna',
      output: [
        input
          ? { type: 'function_call', id: `fc_${id}`, call_id: `call_${id}`, name: 'get_home', arguments: JSON.stringify(input), status: 'completed' }
          : { type: 'message', id: `msg_${id}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'It is free.', annotations: [] }] },
      ],
      usage: { input_tokens: 1, output_tokens: 1 },
    })
  })
  return sent
}
const withTool = (run: (input: any) => Promise<unknown>) => ({
  ...request,
  tools: { get_home: { description: 'Looks up a home', input: z.object({ code: z.string() }), run } },
})
const toldTheAi = (sent: any) => sent.input.filter((item: any) => item.type === 'function_call_output').map((item: any) => item.output)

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

test('the AI is told what a tool returns, and then replies', async () => {
  const sent = openAiUsesTool({ code: 'A-1' })
  const run = vi.fn(async () => ({ rent: 25000 }))

  expect(await ai(withTool(run))).toBe('It is free.')
  expect(run.mock.calls).toEqual([[{ code: 'A-1' }]])
  expect(sent[0].tools).toMatchObject([{ type: 'function', name: 'get_home', description: 'Looks up a home', strict: true }])
  expect(toldTheAi(sent[1]).map((output: string) => JSON.parse(output))).toEqual([{ rent: 25000 }])
})

test('the AI can correct a tool input that is not valid', async () => {
  const sent = openAiUsesTool({ code: 1 }, { code: 'A-1' })
  const run = vi.fn(async () => 'free')

  expect(await ai(withTool(run))).toBe('It is free.')
  expect(run.mock.calls).toEqual([[{ code: 'A-1' }]])
  expect(sent).toHaveLength(3)
})

test('there is no reply if a tool fails, so that the AI cannot make one up', async () => {
  const sent = openAiUsesTool({ code: 'A-1' })
  const failure = new Error('The database is unavailable')

  await expect(ai(withTool(async () => { throw failure }))).rejects.toBe(failure)
  expect(sent).toHaveLength(1)
})

test('an AI that keeps using tools is made to reply', async () => {
  openAiUsesTool(...Array(50).fill({ code: 'A-1' }))
  expect(await ai(withTool(async () => 'free'))).toBe('It is free.')
})

test('what is saved about the Client is sent as chat, not as one of our rules', async () => {
  const sent = openAiAnswers({ type: 'output_text', text: 'Hi Asha', annotations: [] })
  await ai({ ...request, aboutClient: 'Name: Asha' })

  expect(sent().input[0]).toEqual({ role: 'developer', content: 'OUR RULES' })
  expect(sent().input[1]).toMatchObject({ role: 'user', content: [{ text: expect.stringContaining('Name: Asha') }] })
  expect(sent().input).toHaveLength(5)
})
