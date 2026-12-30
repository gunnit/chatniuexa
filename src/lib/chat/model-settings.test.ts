// Run real configuration handlers with an isolated fake session and in-memory records.
import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

const tenant = { plan: 'free' }
const bot = { id: 'bot', tenantId: 'tenant', model: 'gpt-6-luna', tenant }
let collection: typeof import('@/app/api/chatbots/route')
let detail: typeof import('@/app/api/chatbots/[id]/route')
const context = { params: Promise.resolve({ id: bot.id }) }

before(async () => {
  // tsx resolves the app's CJS modules via the same require cache.
  const key = require.resolve('@/lib/auth')
  require.cache[key] = { loaded: true, exports: { auth: async () => ({ user: { tenantId: bot.tenantId } }) } } as NodeModule
  const db = {
    tenant: { findUnique: async () => tenant },
    chatbot: {
      findFirst: async () => bot,
      findMany: async () => [bot],
      count: async () => 0,
      create: async ({ data }: { data: object }) => data,
      update: async ({ data }: { data: object }) => ({ ...bot, ...data }),
    },
    $transaction: (fn: (tx: object) => unknown) => fn(db),
  }
  Object.assign(globalThis, { prisma: db })
  collection = await import('@/app/api/chatbots/route')
  detail = await import('@/app/api/chatbots/[id]/route')
})

const request = (method: string, model?: string) => new NextRequest('https://example.org/api/chatbots', {
  method, body: JSON.stringify({ name: 'Test', model }),
})

for (const [plan, list, model, expected] of [
  ['free', '', 'gpt-6.1-terra', 200],
  ['pro', '', 'gpt-6.2-sol', 200],
  ['pro', 'tenant', 'gpt-6.3-astra', 403],
  ['business', 'other', 'gpt-6.3-astra', 403],
  ['business', 'tenant', 'gpt-6.3-astra', 200],
  ['business', 'tenant', 'gpt-5.4-nano', 400],
  ['business', 'tenant', 'unknown', 400],
] as const) {
  test(`create and change ${model} on ${plan} (allowlist '${list}')`, async () => {
    tenant.plan = plan
    process.env.ASTRA_TENANT_IDS = list
    assert.equal((await collection.POST(request('POST', model))).status, expected === 200 ? 201 : expected)
    assert.equal((await detail.PATCH(request('PATCH', model), context)).status, expected)
  })
}

test('existing models can be re-saved and the active fallback is shown after downgrade', async () => {
  tenant.plan = 'pro'
  bot.model = 'gpt-6-sol'
  assert.equal((await detail.PATCH(request('PATCH', bot.model), context)).status, 200)
  bot.model = 'gpt-6.3-astra'
  const { chatbots } = await (await collection.GET()).json()
  assert.equal(chatbots[0].model, bot.model)
  assert.equal(chatbots[0].effectiveModel, 'gpt-6-luna')
  assert.equal(chatbots[0].tenant, undefined)
  const settings = await (await detail.GET(new NextRequest('https://example.org'), context)).json()
  assert.equal(settings.enterpriseEnabled, false)
  assert.equal(settings.chatbot.tenant, undefined)
})
