import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import ChatModelPicker from '@/app/[locale]/dashboard/chatbots/[id]/ChatModelPicker'
import en from '../../../messages/en.json'
import it from '../../../messages/it.json'

for (const [locale, messages] of Object.entries({ en, it })) {
  const render = (saved = 'gpt-6-luna', enterpriseEnabled = false) => renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale, messages, timeZone: 'UTC',
      children: createElement(ChatModelPicker, { saved, value: saved, enterpriseEnabled, onChange: () => {} }),
    }),
  )
  test(`model picker (${locale}) renders recommendations, gated access and legacy notices`, () => {
    const standard = render()
    assert.equal(standard.match(/type="radio"/g)?.length, 3)
    assert.ok(standard.includes(messages.chatbotDetail.modelDefault))
    assert.ok(standard.includes(messages.chatbotDetail.modelTerra))
    assert.match(standard, /20× Luna/)
    assert.doesNotMatch(standard, /Astra|GPT-5/)
    assert.match(render('gpt-6.3-astra', true), /80× Luna/)
    assert.ok(render('gpt-6.3-astra').includes(messages.chatbotDetail.modelFallback))
    assert.ok(render('gpt-6-sol').includes(messages.chatbotDetail.modelPrevious))
  })
}
