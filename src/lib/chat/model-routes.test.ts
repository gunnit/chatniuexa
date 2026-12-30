// Exercise both public routes, SDK request serialization and cost settlement together.
// All traffic and data are synthetic. Each test file runs in its own Node process.
import { before, test, after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

let chatbot: { model: string; tenantId: string; tenant: { plan: string }; webSearchEnabled: boolean }
let sent: Record<string, unknown>
let settled: { cost: number; tokens: number } | null
let chat: typeof import('@/app/api/chat/route').POST
let stream: typeof import('@/app/api/chat/stream/route').POST

before(async () => {
  // The app's rate limiter schedules cleanup intervals for its server lifetime.
  mock.timers.enable({ apis: ['setInterval'] })
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.ASTRA_TENANT_IDS = 'enabled'
  Object.assign(globalThis, { prisma: {
    chatbot: { findUnique: async () => ({ ...chatbot, id: 'bot', temperature: 0.4, allowedDomains: ['example.org'] }) },
    chatbotMcpServer: { findMany: async () => [] },
    conversation: { findFirst: async () => ({ id: 'thread', messages: [] }) },
    message: { create: async () => ({ id: 'msg' }) },
    usageLimit: { upsert: async () => ({}) },
    usageLog: {
      create: async () => ({ id: 'log' }),
      updateMany: ({ data }: { data: typeof settled }) => { settled = data },
    },
    $queryRaw: async (sql: TemplateStringsArray) => sql.join('').includes('UPDATE usage_limits') ? [{ id: 'limit' }] : [],
    $queryRawUnsafe: async () => [],
    $executeRaw: async () => 1,
    $transaction: async (calls: Promise<unknown>[]) => Promise.all(calls),
  } })
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.endsWith('/embeddings')) return Response.json({ data: [{ embedding: 'AACAPw==' }] })
    sent = JSON.parse(String(init?.body))
    const events = (data: unknown[]) => new Response(
      data.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join('') + 'data: [DONE]\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } },
    )
    if (url.endsWith('/responses')) {
      const usage = { input_tokens: 1000, output_tokens: 200, total_tokens: 1200 }
      if (sent.stream) return events([
        { type: 'response.output_text.delta', item_id: 'm', content_index: 0, delta: 'Ciao' },
        { type: 'response.completed', response: { status: 'completed', usage } },
      ])
      return Response.json({ status: 'completed', usage,
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'Hello' }] }] })
    }
    const usage = { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200 }
    if (sent.stream) return events([
      { choices: [{ index: 0, delta: { content: 'Ciao' }, finish_reason: 'stop' }] },
      { choices: [], usage },
    ])
    return Response.json({ choices: [{ message: { content: 'Hello' }, finish_reason: 'stop' }], usage })
  }
  chat = (await import('@/app/api/chat/route')).POST
  stream = (await import('@/app/api/chat/stream/route')).POST
})

after(() => mock.timers.reset())

for (const [saved, plan, effective, effort, cost] of [
  ['gpt-6-luna', 'free', 'gpt-6-luna', 'none', 0.0002],
  ['gpt-6.1-terra', 'pro', 'gpt-6.1-terra', 'none', 0.002],
  ['gpt-6.2-sol', 'pro', 'gpt-6.2-sol', 'low', 0.004],
  ['gpt-6.3-astra', 'business', 'gpt-6.3-astra', 'low', 0.016],
  ['gpt-6.3-astra', 'pro', 'gpt-6-luna', 'none', 0.0002],
  ['gpt-6-sol', 'pro', 'gpt-6-sol', 'none', 0.004],
] as const) {
  for (const streaming of [false, true]) {
    for (const tools of [false, true]) {
      if (tools && plan === 'free') continue
      test(`${saved} on ${plan}, stream=${streaming}, tools=${tools}: send and charge ${effective}`, async () => {
        chatbot = { model: saved, tenantId: 'enabled', tenant: { plan }, webSearchEnabled: tools }
        settled = null
        sent = {}
        const request = new NextRequest('https://example.org/api/chat' + (streaming ? '/stream' : ''), {
          method: 'POST',
          headers: { origin: 'https://example.org', 'x-forwarded-for': streaming ? '192.0.2.1' : '192.0.2.2' },
          body: JSON.stringify({ chatbotId: 'bot', sessionId: 'test', message: streaming ? 'Buongiorno' : 'Hello' }),
        })
        const response = await (streaming ? stream : chat)(request)
        const answer = await response.text()
        assert.equal(response.status, 200, answer)
        assert.match(answer, streaming ? /Ciao/ : /Hello/)
        assert.equal(sent.model, effective)
        assert.equal('temperature' in sent, effort === 'none')
        if (effort === 'none') assert.equal(sent.temperature, 0.4)
        assert.equal(sent[tools ? 'max_output_tokens' : 'max_completion_tokens'], effort === 'none' ? 4096 : 8192)
        if (tools) {
          assert.deepEqual(sent.reasoning, { effort })
          assert.deepEqual(sent.tools, [{ type: 'web_search' }])
        } else {
          assert.equal(sent.reasoning_effort, effort)
        }
        assert.deepEqual(settled, { tokens: 1200, cost })
      })
    }
  }
}
