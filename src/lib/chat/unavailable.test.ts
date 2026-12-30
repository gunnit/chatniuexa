import { test } from 'node:test'
import assert from 'node:assert/strict'
import { providerRejection, unavailableResponse } from './unavailable'

test('recognizes exhausted credits and distinguishes rate limits from unrelated failures', () => {
  assert.equal(providerRejection({ status: 429, code: 'credit_balance_exhausted' }), 'quota')
  assert.equal(providerRejection({ status: 429, type: 'insufficient_quota' }), 'quota')
  assert.equal(providerRejection({ status: 429, code: 'rate_limit_exceeded' }), 'rate_limit')
  for (const other of [null, '429', new Error('429'), { status: 500 }, { status: 403 }]) {
    assert.equal(providerRejection(other), null)
  }
})

test('outage links are bilingual, scoped to Ask ICCS and never echo visitor input', () => {
  const iccs = 'cmn93l00d00d713vkdcnkymzn'
  const it = unavailableResponse(iccs, 'Dove trovo la directory dei soci? test@example.com')
  assert.equal(it.code, 'CHAT_UNAVAILABLE')
  assert.match(it.error, /Soci\]\(https:\/\/italchamber\.org\.sg\/membership-directory\/corporate\)/)
  assert.doesNotMatch(it.error, /example\.com/)
  const en = unavailableResponse(iccs, 'How do I join?')
  assert.match(en.error, /Join ICCS/)
  assert.match(en.error, /Embassy guide/)
  assert.doesNotMatch(unavailableResponse('unrelated', 'How do I join?').error, /ICCS|italchamber/)
})
