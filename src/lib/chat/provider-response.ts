import { NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { settleChatUsage, type UsageCheck } from '@/lib/usage'
import { providerRejection, unavailableResponse } from './unavailable'

export interface PendingChat {
  chatbotId: string
  message: string
  headers: Record<string, string>
  usage: Promise<UsageCheck>
}

/** Only an upstream refusal before the model accepted a request can release
 * the token reservation. Keep the daily request counter for abuse prevention.
 */
export async function providerErrorResponse(error: unknown, pending?: PendingChat) {
  const rejection = providerRejection(error)
  if (!pending || !rejection) return null

  // Streaming starts retrieval and the usage reservation in parallel.
  const usage = await pending.usage.catch(() => null)
  if (usage?.allowed) {
    await settleChatUsage(usage.reservation, { inputTokens: 0, outputTokens: 0 })
  }
  logger.error('Chat provider rejected request', { chatbotId: pending.chatbotId, rejection })
  return NextResponse.json(unavailableResponse(pending.chatbotId, pending.message), {
    status: 503,
    headers: { ...pending.headers, 'Cache-Control': 'no-store' },
  })
}
