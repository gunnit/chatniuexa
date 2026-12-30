// Shared by the dashboard, request builders, API validation and usage estimates.
// Standard text rates in USD per million tokens up to 272K input tokens.
// Verified against developers.openai.com/api/docs/models on 2026-12-30.
export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high'

export interface ChatModelInfo {
  id: string
  label: string
  inputPer1M: number
  outputPer1M: number
  /** Omit only for older models that default to no reasoning. */
  reasoningEffort?: ReasoningEffort
  supportsTemperature: boolean
  /** Existing bots retain their settings. Previous models cannot be newly assigned. */
  previous?: boolean
  /** Separate administrator opt-in is required in addition to the Business plan. */
  enterpriseOnly?: boolean
  shutdownAt?: number
  /** Translation key for the model picker. */
  description?: 'modelLuna' | 'modelTerra' | 'modelSol' | 'modelAstra'
}

export const CHAT_MODELS: readonly ChatModelInfo[] = [
  {
    id: 'gpt-6-luna',
    label: 'GPT-6 Luna',
    description: 'modelLuna',
    inputPer1M: 0.1,
    outputPer1M: 0.5,
    reasoningEffort: 'none',
    supportsTemperature: true,
  },
  {
    id: 'gpt-6.1-terra',
    label: 'GPT-6.1 Terra',
    description: 'modelTerra',
    inputPer1M: 1,
    outputPer1M: 5,
    reasoningEffort: 'none',
    supportsTemperature: true,
  },
  {
    id: 'gpt-6.2-sol',
    label: 'GPT-6.2 Sol',
    description: 'modelSol',
    inputPer1M: 2,
    outputPer1M: 10,
    reasoningEffort: 'low',
    supportsTemperature: false,
  },
  {
    id: 'gpt-6.3-astra',
    label: 'GPT-6.3 Astra',
    description: 'modelAstra',
    inputPer1M: 8,
    outputPer1M: 40,
    reasoningEffort: 'low',
    supportsTemperature: false,
    enterpriseOnly: true,
  },
  // Keep the original Sol's parameters distinct from GPT-6.2 Sol.
  { id: 'gpt-6-sol', label: 'GPT-6 Sol', inputPer1M: 2, outputPer1M: 10, reasoningEffort: 'none', supportsTemperature: true, previous: true },
  { id: 'gpt-5.4', label: 'GPT-5.4', inputPer1M: 2.5, outputPer1M: 15.0, supportsTemperature: true, previous: true },
  { id: 'gpt-5.4-mini', label: 'GPT-5.4 Mini', inputPer1M: 0.75, outputPer1M: 4.5, supportsTemperature: true, previous: true },
  { id: 'gpt-5.4-nano', label: 'GPT-5.4 Nano', inputPer1M: 0.2, outputPer1M: 1.25, supportsTemperature: true, previous: true, shutdownAt: Date.UTC(2027, 3, 1) },
  { id: 'gpt-5.2', label: 'GPT-5.2', inputPer1M: 1.75, outputPer1M: 14.0, supportsTemperature: true, previous: true },
]

export const DEFAULT_CHAT_MODEL = 'gpt-6-luna'

export function getChatModel(id: string): ChatModelInfo | undefined {
  return CHAT_MODELS.find((m) => m.id === id)
}

/** The dashboard and both write APIs must agree on new assignments. */
export function isSelectableChatModel(id: string, enterpriseEnabled = false): boolean {
  const info = getChatModel(id)
  return !!info && !info.previous && (!info.enterpriseOnly || enterpriseEnabled)
}

/** Resolve once per request, before reserving usage. Never rewrite a saved setting. */
export function effectiveChatModel(id: string, enterpriseEnabled: boolean, now = Date.now()): string {
  const info = getChatModel(id)
  if (info?.enterpriseOnly && !enterpriseEnabled) return DEFAULT_CHAT_MODEL
  if (info?.shutdownAt !== undefined && now >= info.shutdownAt) return DEFAULT_CHAT_MODEL
  return id
}

// Reasoning tokens share the answer budget. Leave room for a full visible answer.
export const CHAT_MAX_COMPLETION_TOKENS = 4096
export function chatOutputBudget(model: string): number {
  const effort = getChatModel(model)?.reasoningEffort
  return effort && effort !== 'none' ? 8192 : CHAT_MAX_COMPLETION_TOKENS
}

/** Reasoning params for `chat.completions.create` — spread into the request body. */
export function chatCompletionsReasoning(model: string): { reasoning_effort?: ReasoningEffort } {
  const effort = getChatModel(model)?.reasoningEffort
  return effort ? { reasoning_effort: effort } : {}
}

/** Reasoning params for `responses.create` — spread into the request body. */
export function responsesReasoning(model: string): { reasoning?: { effort: ReasoningEffort } } {
  const effort = getChatModel(model)?.reasoningEffort
  return effort ? { reasoning: { effort } } : {}
}

/**
 * Whether requests to this model may carry `temperature`. Also requires the
 * effort we send to be `none` (omitted = the model's default, which the flag
 * already accounts for), so raising a model's `reasoningEffort` can never start
 * sending a parameter OpenAI rejects. Unknown ids → false.
 */
export function supportsTemperature(model: string): boolean {
  const info = getChatModel(model)
  if (!info?.supportsTemperature) return false
  return info.reasoningEffort === undefined || info.reasoningEffort === 'none'
}

/** Temperature param for `chat.completions.create` and `responses.create` — spread into the request body. */
export function temperatureParam(model: string, temperature: number | undefined): { temperature?: number } {
  return temperature !== undefined && supportsTemperature(model) ? { temperature } : {}
}
