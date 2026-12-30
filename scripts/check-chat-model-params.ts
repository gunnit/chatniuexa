/**
 * Run with OPENAI_API_KEY and: npx tsx scripts/check-chat-model-params.ts
 * Optional model IDs restrict the run (including previous models for comparisons).
 * Uses synthetic documents only. No database or visitor sessions. Four bounded
 * requests per model, no retries, tools attached but never invoked.
 */
import OpenAI from 'openai'
import { getOpenAI } from '../src/lib/openai'
import {
  CHAT_MODELS, chatCompletionsReasoning, responsesReasoning, temperatureParam,
} from '../src/lib/models'

const fixtures = [
  {
    name: 'chat/it',
    question: 'Usa solo questa scheda. Orario estivo 16:00, invernale 13:15. A che ora si chiude in inverno? Rispondi solo con HH:MM.',
    expected: '13:15',
  },
  {
    name: 'chat/en',
    question: 'Use only this record. Delivery takes 6 days. What is the return period? If missing, reply UNKNOWN. Otherwise reply with the number of days only.',
    expected: 'UNKNOWN',
  },
  {
    name: 'responses/en',
    question: 'Use these records: [A] yearly fee EUR 270. [B] monthly fee EUR 35. Give the cheaper annual total and its source. Reply only in the form EUR 123 [X].',
    expected: 'EUR 270 [A]',
  },
  {
    name: 'responses+web_search/it',
    question: 'Usa solo queste fonti: [A] durata 3 giorni, [B] durata 5 giorni. Quale corso dura di più? Rispondi solo con il codice della fonte tra parentesi quadre.',
    expected: '[B]',
  },
]

type Fixture = typeof fixtures[number]
const requestOptions = { timeout: 45_000, maxRetries: 0 }

async function run(model: string, fixture: Fixture) {
  const openai = getOpenAI()
  const common = { model, store: false, ...temperatureParam(model, 0.7) }
  const cap = 1024
  if (fixture.name.startsWith('chat/')) {
    const reply = await openai.chat.completions.create({
      ...common,
      messages: [{ role: 'user', content: fixture.question }],
      max_completion_tokens: cap,
      ...chatCompletionsReasoning(model),
    }, requestOptions)
    const choice = reply.choices[0]
    return {
      passed: choice?.finish_reason === 'stop' && choice.message.content?.trim() === fixture.expected,
      input: reply.usage?.prompt_tokens,
      output: reply.usage?.completion_tokens,
    }
  }

  const withSearch = fixture.name.includes('web_search')
  const reply = await openai.responses.create({
    ...common,
    input: fixture.question,
    ...(withSearch ? { tools: [{ type: 'web_search' as const }], tool_choice: 'none' as const } : {}),
    max_output_tokens: cap,
    ...responsesReasoning(model),
  }, requestOptions)
  return {
    passed: reply.status === 'completed' && reply.output_text?.trim() === fixture.expected,
    input: reply.usage?.input_tokens,
    output: reply.usage?.output_tokens,
  }
}

async function main() {
  const ids = process.argv.slice(2)
  if (ids.some((id) => !CHAT_MODELS.some((m) => m.id === id))) throw new Error('Unknown model')
  const selected = CHAT_MODELS.filter((m) => ids.length ? ids.includes(m.id) : !m.previous && !m.enterpriseOnly)
  if (!process.env.OPENAI_API_KEY) throw new Error('Missing API key')
  let failures = 0
  for (const model of selected) {
    for (const fixture of fixtures) {
      const start = performance.now()
      try {
        const { passed, input, output } = await run(model.id, fixture)
        const ok = passed && input !== undefined && output !== undefined
        const elapsed = Math.round(performance.now() - start)
        const usd = input !== undefined && output !== undefined
          ? ((input * model.inputPer1M + output * model.outputPer1M) / 1e6).toFixed(6)
          : 'unknown'
        console.log(model.id, fixture.name, ok ? 'PASS' : 'FAIL', elapsed + 'ms', 'tokens', input, output, 'standard USD', usd)
        if (!ok) failures++
      } catch (error) {
        const status = error instanceof OpenAI.APIError ? error.status : undefined
        // Never log provider error bodies or request headers.
        console.error(model.id, fixture.name, 'FAIL', status ?? 'request error')
        failures++
        if (status === 401 || status === 429) throw new Error('Account unavailable')
        if (status === 403 || status === 404) break
      }
    }
  }
  if (failures) process.exitCode = 1
}

main().catch(() => {
  console.error('Model check stopped. Verify the model IDs, API access and available quota.')
  process.exitCode = 1
})
