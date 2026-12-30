import { before, test } from 'node:test'
import assert from 'node:assert/strict'

// Module imports in this isolated test process see a fake client and database.
let processor: typeof import('./processor')
let behavior: 'reject' | 'short' | 'ok' = 'reject'
const events: string[] = []
const record = (event: string) => async () => {
  events.push(event)
  return { id: 'record' }
}

before(async () => {
  process.env.OPENAI_API_KEY = 'test-key'
  Object.assign(globalThis, { prisma: {
    document: {
      findUnique: async () => ({ dataSourceId: 'live', dataSource: { status: 'COMPLETE' } }),
      update: record('update document'), create: record('create document'), deleteMany: record('delete document'),
    },
    chunk: { create: record('create chunk'), deleteMany: record('delete chunks') },
    dataSource: { update: async ({ data }: { data: { status: string } }) => events.push(data.status) },
    $executeRawUnsafe: record('save embedding'),
  } })
  const { getOpenAI, EMBEDDING_DIMENSIONS } = await import('../openai')
  Object.assign(getOpenAI().embeddings, {
    create: async () => {
      events.push('embed')
      if (behavior === 'reject') throw Object.assign(new Error('quota'), { status: 429 })
      if (behavior === 'short') return { data: [] }
      return { data: [{ index: 0, embedding: Array(EMBEDDING_DIMENSIONS).fill(0.5) }] }
    },
  })
  processor = await import('./processor')
})

for (const target of ['directory', 'events']) {
  const refresh = async (content: string) => {
    if (target === 'directory') return processor.reprocessDocumentContent('directory', content)
    return processor.processUrl({ dataSourceId: 'events', url: 'https://example.org/events', content, stageBeforeWrite: true })
  }

  test(`${target} keeps the published version when upstream rejects or returns incomplete data`, async () => {
    events.length = 0
    await assert.rejects(refresh('  '), /Empty replacement/)
    assert.deepEqual(events, [])
    for (const mode of ['reject', 'short'] as const) {
      events.length = 0
      behavior = mode
      await assert.rejects(refresh('Public content'), mode === 'reject' ? /quota/ : /incomplete/)
      assert.deepEqual(events, ['embed'])
    }
  })

  test(`${target} publishes only after successful embedding, without a second provider call`, async () => {
    events.length = 0
    behavior = 'ok'
    await refresh('Public content')
    assert.equal(events[0], 'embed')
    assert.equal(events.filter(x => x === 'embed').length, 1)
    assert.ok(events.includes('save embedding'))
    assert.equal(events.at(-1), 'COMPLETE')
  })
}
