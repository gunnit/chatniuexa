'use client'

import { useTranslations } from 'next-intl'
import { CHAT_MODELS, DEFAULT_CHAT_MODEL, effectiveChatModel, getChatModel, isSelectableChatModel } from '@/lib/models'

interface Props {
  value: string
  saved: string
  disabled?: boolean
  enterpriseEnabled: boolean
  onChange: (value: string) => void
}

export default function ChatModelPicker({ value, saved, disabled, enterpriseEnabled, onChange }: Props) {
  const t = useTranslations('chatbotDetail')
  const choices = CHAT_MODELS.filter((m) => isSelectableChatModel(m.id, enterpriseEnabled))
  const previous = !isSelectableChatModel(saved, enterpriseEnabled)
  const savedInfo = getChatModel(saved)
  const defaultInfo = getChatModel(DEFAULT_CHAT_MODEL)!
  const fallback = effectiveChatModel(saved, enterpriseEnabled) !== saved

  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-70">
      <legend className="text-sm font-medium text-slate-700">{t('model')}</legend>
      <div className="mt-2 space-y-2">
        {choices.map((m) => (
          <label
            key={m.id}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors focus-within:ring-2 focus-within:ring-teal-500/40 ${
              m.id === value ? 'border-teal-600 bg-teal-50/60' : 'border-slate-200 bg-white hover:border-teal-400'
            }`}
          >
            <input
              type="radio"
              name="chatModel"
              value={m.id}
              checked={value === m.id}
              onChange={() => onChange(m.id)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700"
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">{m.label}</span>
                {m.id === DEFAULT_CHAT_MODEL ? (
                  <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-medium text-teal-800">{t('modelDefault')}</span>
                ) : (
                  <span className="text-xs font-medium text-slate-600">{t('modelRelativeCost', { multiple: m.inputPer1M / defaultInfo.inputPer1M })}</span>
                )}
              </span>
              {m.description && <span className="mt-1 block text-sm text-slate-600">{t(m.description)}</span>}
            </span>
          </label>
        ))}
        {previous && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <input
              type="radio"
              name="chatModel"
              value={saved}
              checked={value === saved}
              onChange={() => onChange(saved)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700"
            />
            <span>
              <span className="block font-semibold">{savedInfo?.label ?? saved}</span>
              {fallback ? t('modelFallback') : savedInfo?.shutdownAt ? t('modelSunset') : t('modelPrevious')}
            </span>
          </label>
        )}
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-500">{t('modelCostNote')}</p>
    </fieldset>
  )
}
