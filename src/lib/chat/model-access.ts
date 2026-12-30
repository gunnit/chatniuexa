import { effectiveChatModel } from '@/lib/models'

// The allowlist is server-only. Never pass tenant IDs or environment values to the picker.
export function enterpriseModelsEnabled(
  tenantId: string,
  plan: string | undefined,
  allowed = process.env.ASTRA_TENANT_IDS ?? '',
): boolean {
  return plan === 'business' && !!tenantId && allowed.split(',').some((id) => id.trim() === tenantId)
}

export function modelForChatbot(bot: { model: string; tenantId: string; tenant: { plan: string } }): string {
  return effectiveChatModel(bot.model, enterpriseModelsEnabled(bot.tenantId, bot.tenant.plan))
}
