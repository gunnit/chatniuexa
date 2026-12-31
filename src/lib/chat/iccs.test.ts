import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ICCS_BOT_ID, iccsDirectoryFallback } from './iccs'
import { needsProfile, syncMember, usableMemberProfile } from '../documents/iccs-member'

test('ICCS profile answers offer one bilingual directory fallback and leave other bots alone', () => {
  const answer = '[Example](https://italchamber.org.sg/membership-directory/corporate/123#page-member-ajax)'
  const en = iccsDirectoryFallback(ICCS_BOT_ID, answer, 'Which members?')
  assert.match(en, /search by company name/)
  assert.match(iccsDirectoryFallback(ICCS_BOT_ID, answer, 'Quali soci?'), /cerca l’azienda/)
  assert.equal(iccsDirectoryFallback(ICCS_BOT_ID, answer + en, 'Which members?'), '')
  assert.equal(iccsDirectoryFallback(ICCS_BOT_ID, 'No profile here.', 'Which members?'), '')
  assert.equal(iccsDirectoryFallback('another-bot', answer, 'Which members?'), '')
})

test('renamed members get the new label, never an error page or the old company contact details', () => {
  const existing = { name: 'Old firm', about: 'Former company phone and email' }
  const problem = 'The website encountered an unexpected error. Try again later.'
  assert.ok(needsProfile(undefined, 'First listing'))
  assert.ok(needsProfile(existing, 'New firm'))
  assert.equal(usableMemberProfile(problem), false)
  const pending = syncMember(existing, 'New firm', problem)
  assert.equal(pending.name, 'New firm')
  assert.doesNotMatch(pending.about, /phone|unexpected error/)
  assert.ok(needsProfile(pending, 'New firm'))
  const updated = syncMember(pending, 'New firm', 'Fresh information')
  assert.deepEqual(updated, { name: 'New firm', about: 'Fresh information' })
  assert.equal(needsProfile(updated, 'New firm'), false)
  assert.equal(needsProfile(updated, 'NEW FIRM.'), false)
  assert.equal(syncMember(updated, 'NEW FIRM.').about, updated.about)
  assert.deepEqual(syncMember(updated, 'New firm', problem), updated)
  assert.throws(() => syncMember(existing, 'Broken]('))
})
