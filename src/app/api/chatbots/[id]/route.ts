import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getPlanLimits, type PlanId } from '@/lib/plans'
import { isSelectableChatModel } from '@/lib/models'
import { enterpriseModelsEnabled } from '@/lib/chat/model-access'
import { z } from 'zod'

// GET /api/chatbots/[id] - Get a specific chatbot
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user?.tenantId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params

  const result = await prisma.chatbot.findFirst({
    include: { tenant: { select: { plan: true } } },
    where: {
      id,
      tenantId: session.user.tenantId,
    },
  })

  if (!result) {
    return NextResponse.json({ error: 'Chatbot not found' }, { status: 404 })
  }

  const { tenant, ...chatbot } = result
  return NextResponse.json({ chatbot, enterpriseEnabled: enterpriseModelsEnabled(chatbot.tenantId, tenant.plan) })
}

// PATCH /api/chatbots/[id] - Update a chatbot
const updateChatbotSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullish(),
  systemPrompt: z.string().nullish(),
  temperature: z.number().min(0).max(2).optional(),
  model: z.string().optional(),
  primaryColor: z.string().nullish(),
  secondaryColor: z.string().nullish(),
  welcomeEyebrow: z.string().max(40).nullish(),
  welcomeHeadline: z.string().max(80).nullish(),
  welcomeMessage: z.string().nullish(),
  showBranding: z.boolean().optional(),
  showSources: z.boolean().optional(),
  suggestedPrompts: z.array(z.string()).max(4).optional(),
  followUpSuggestions: z.boolean().optional(),
  chatIconType: z.enum(['default', 'preset', 'custom']).optional(),
  chatIconPreset: z.string().max(30).nullish(),
  chatIconImage: z.string().max(50000).nullish(),
  shareToken: z.string().max(20).nullish(),
  webSearchEnabled: z.boolean().optional(),
  voiceEnabled: z.boolean().optional(),
  voiceName: z.string().max(30).optional(),
  voiceGreeting: z.string().max(300).nullish(),
  voiceSpeakGreeting: z.boolean().optional(),
  voiceTone: z.enum(['default', 'friendly', 'professional', 'energetic', 'calm']).optional(),
  voiceLanguage: z.enum(['auto', 'en', 'it']).optional(),
  voiceSpeed: z.number().min(0.75).max(1.25).optional(),
})

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user?.tenantId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params

  // Verify ownership
  const existing = await prisma.chatbot.findFirst({
    include: { tenant: { select: { plan: true } } },
    where: {
      id,
      tenantId: session.user.tenantId,
    },
  })

  if (!existing) {
    return NextResponse.json({ error: 'Chatbot not found' }, { status: 404 })
  }

  try {
    const body = await request.json()
    const data = updateChatbotSchema.parse(body)

    // Only models we offer can be newly assigned. Re-saving a bot's current model
    // is always allowed, so a bot on a no-longer-offered model can still save other settings.
    if (data.model !== undefined && data.model !== existing.model) {
      if (!isSelectableChatModel(data.model, true)) {
        return NextResponse.json({ error: 'Unsupported model' }, { status: 400 })
      }
      if (!isSelectableChatModel(data.model, enterpriseModelsEnabled(existing.tenantId, existing.tenant.plan))) {
        return NextResponse.json({ error: 'Model not enabled for this account' }, { status: 403 })
      }
    }

    if (data.voiceEnabled && !getPlanLimits(existing.tenant.plan as PlanId).voiceEnabled) {
      return NextResponse.json({ error: 'Voice requires the Business plan' }, { status: 403 })
    }

    console.log('[PATCH chatbot] saving suggestedPrompts:', JSON.stringify(data.suggestedPrompts))

    const chatbot = await prisma.chatbot.update({
      where: { id },
      data,
    })

    console.log('[PATCH chatbot] saved suggestedPrompts:', JSON.stringify(chatbot.suggestedPrompts))

    return NextResponse.json({ chatbot })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid input', details: error.issues },
        { status: 400 }
      )
    }
    console.error('Error updating chatbot:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/chatbots/[id] - Delete a chatbot
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user?.tenantId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params

  // Verify ownership
  const chatbot = await prisma.chatbot.findFirst({
    where: {
      id,
      tenantId: session.user.tenantId,
    },
  })

  if (!chatbot) {
    return NextResponse.json({ error: 'Chatbot not found' }, { status: 404 })
  }

  await prisma.chatbot.delete({
    where: { id },
  })

  return NextResponse.json({ success: true })
}
