import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHAT_MODELS, DEFAULT_CHAT_MODEL, effectiveChatModel, isSelectableChatModel, temperatureParam } from '../models'
import { enterpriseModelsEnabled } from './model-access'

test('only current models are selectable, with unique IDs and consistent comparison rates', () => {
  assert.equal(DEFAULT_CHAT_MODEL, 'gpt-6-luna')
  assert.equal(new Set(CHAT_MODELS.map((m) => m.id)).size, CHAT_MODELS.length)
  assert.deepEqual(CHAT_MODELS.filter((m) => isSelectableChatModel(m.id)).map((m) => m.id),
    ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol'])
  for (const m of CHAT_MODELS.filter((m) => isSelectableChatModel(m.id, true))) {
    assert.equal(m.outputPer1M, 5 * m.inputPer1M, 'price comparison must hold for both token directions')
  }
  assert.equal(isSelectableChatModel('invalid', true), false)
  assert.deepEqual(temperatureParam('invalid', 0.3), {})
  assert.deepEqual(temperatureParam('gpt-6.1-terra', 0), { temperature: 0 })
})

test('only explicitly enabled Business accounts can select Astra', () => {
  const list = ' alpha , beta '
  for (const plan of ['pro', 'free', 'enterprise', undefined]) {
    assert.equal(enterpriseModelsEnabled('alpha', plan, list), false)
  }
  assert.equal(enterpriseModelsEnabled('alpha', 'business', ''), false)
  assert.equal(enterpriseModelsEnabled('al', 'business', list), false)
  assert.equal(enterpriseModelsEnabled('alpha', 'business', list), true)
  assert.equal(isSelectableChatModel('gpt-6.3-astra'), false)
  assert.equal(isSelectableChatModel('gpt-6.3-astra', true), true)
  assert.equal(effectiveChatModel('gpt-6.3-astra', false), DEFAULT_CHAT_MODEL)
})

test('support saved choices without assigning old versions to new bots', () => {
  const retirement = Date.parse('2027-04-01T00:00:00Z')
  for (const m of CHAT_MODELS.filter((m) => m.previous)) {
    assert.equal(isSelectableChatModel(m.id, true), false)
    assert.equal(effectiveChatModel(m.id, false, retirement - 1), m.id)
  }
  assert.equal(effectiveChatModel('gpt-5.4-nano', false, retirement), DEFAULT_CHAT_MODEL)
  assert.equal(effectiveChatModel('gpt-6-sol', false, retirement), 'gpt-6-sol')
})
