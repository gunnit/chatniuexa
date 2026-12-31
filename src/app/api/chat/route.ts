import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { generateChatResponse, prepareStreamingContext } from '@/lib/chat/rag'
import { buildChatbotTools } from '@/lib/chat/tools'
import { modelForChatbot } from '@/lib/chat/model-access'
import { generateChatResponseWithTools } from '@/lib/chat/responses'
import { chronologicalHistory, recentMessagesInclude } from '@/lib/chat/history'
import { getLinkRewrite } from '@/lib/chat/member-links'
import { generateFollowUpSuggestions } from '@/lib/chat/suggestions'
import { logUsage, recordAuxiliaryChatUsage, settleChatUsage, type TokenUsage } from '@/lib/usage'
import { providerErrorResponse, type PendingChat } from '@/lib/chat/provider-response'
import { getCorsHeaders } from '@/lib/cors'
import { isChatbotOriginAllowed } from '@/lib/origin'
import { rateLimit } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { z } from 'zod'

const chatSchema = z.object({
  chatbotId: z.string().min(1, 'Chatbot ID is required'),
  sessionId: z.string().min(1, 'Session ID is required'),
  message: z.string().min(1, 'Message is required').max(4000, 'Message too long'),
})

// Handle CORS preflight
export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { headers: getCorsHeaders(request.headers.get('origin')) })
}

// POST /api/chat - Send a message and get a response
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')

  // Rate limit by IP
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const rl = rateLimit(ip)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: getCorsHeaders(origin) }
    )
  }

  let pending: PendingChat | undefined
  try {
    const body = await request.json()
    const { chatbotId, sessionId, message } = chatSchema.parse(body)

    // Get chatbot (no auth required - this is the public API)
    const chatbot = await prisma.chatbot.findUnique({
      where: { id: chatbotId },
      include: { tenant: { select: { plan: true } } },
    })

    if (!chatbot) {
      return NextResponse.json(
        { error: 'Chatbot not found' },
        { status: 404, headers: getCorsHeaders(origin) }
      )
    }

    const corsHeaders = getCorsHeaders(origin, 'POST, OPTIONS', chatbot.allowedDomains)

    if (!isChatbotOriginAllowed({ origin, referer, allowedDomains: chatbot.allowedDomains, chatbotId: chatbot.id })) {
      return NextResponse.json(
        { error: 'Origin not allowed for this chatbot' },
        { status: 403, headers: corsHeaders }
      )
    }

    const model = modelForChatbot(chatbot)
    // Check usage limits (estimate ~500 tokens per message)
    const usagePromise = logUsage({
      tenantId: chatbot.tenantId,
      chatbotId: chatbot.id,
      type: 'chat',
      tokens: 500, // Estimated, will be updated after actual response
      model,
    })

    const usageCheck = await usagePromise
    pending = { chatbotId, message, headers: corsHeaders, usage: usagePromise }
    if (!usageCheck.allowed) {
      return NextResponse.json(
        { error: usageCheck.reason || 'Usage limit exceeded' },
        { status: 429, headers: corsHeaders }
      )
    }

    // Get or create conversation
    let conversation = await prisma.conversation.findFirst({
      where: {
        chatbotId,
        sessionId,
      },
      include: recentMessagesInclude, // the latest 20 messages, newest first
    })

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          chatbotId,
          sessionId,
        },
        include: {
          messages: true,
        },
      })
    }

    // Build conversation history (the latest messages, oldest first)
    const history = chronologicalHistory(conversation.messages)

    // Decide path: bots with tools enabled answer via the Responses API; all
    // other bots use the unchanged Chat Completions RAG path.
    const [tools, rewriteLink] = await Promise.all([
      buildChatbotTools(chatbot),
      getLinkRewrite(chatbot.tenantId, chatbot.id),
    ])

    let response: {
      content: string
      sources: Awaited<ReturnType<typeof generateChatResponse>>['sources']
      confidence: 'high' | 'medium' | 'low'
      confidenceScore: number
      usage?: TokenUsage
    }

    if (tools.length > 0) {
      // Reuse the RAG retrieval to ground the bot, then let the model also reach
      // its tools (web search / MCP).
      const { context, streamingContext } = await prepareStreamingContext(chatbot.tenantId, message, { chatbotId: chatbot.id })
      const result = await generateChatResponseWithTools(context, message, history, {
        systemPrompt: chatbot.systemPrompt || undefined,
        model,
        temperature: chatbot.temperature,
        tools,
        chatbotId: chatbot.id,
        iccsSectorList: streamingContext.iccsSectorList,
        rewriteLink,
      })
      response = {
        content: result.content,
        sources: streamingContext.sources,
        confidence: streamingContext.confidence,
        confidenceScore: streamingContext.confidenceScore,
        usage: result.usage,
      }
    } else {
      response = await generateChatResponse(chatbot.tenantId, message, history, {
        systemPrompt: chatbot.systemPrompt || undefined,
        model,
        temperature: chatbot.temperature,
        rewriteLink,
      })
    }

    pending = undefined // the model completed successfully
    // Replace the up-front estimate with the tokens OpenAI reported (best effort)
    if (response.usage) void settleChatUsage(usageCheck.reservation, response.usage)

    // Follow-up questions (never throws; null = none), generated while the messages are saved
    const suggestionsPromise = chatbot.followUpSuggestions
      ? generateFollowUpSuggestions({
          botName: chatbot.name,
          botDescription: chatbot.description,
          history,
          userMessage: message,
          answer: response.content,
          sourceTitles: response.sources.map((s) => s.documentTitle),
        })
      : Promise.resolve(null)

    // Save user message
    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'USER',
        content: message,
      },
    })

    // Save assistant message with sources
    const assistantMessage = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'ASSISTANT',
        content: response.content,
        sources: response.sources as object[],
      },
    })

    const suggestionsResult = await suggestionsPromise
    if (suggestionsResult?.usage) {
      void recordAuxiliaryChatUsage({
        reservation: usageCheck.reservation,
        chatbotId: chatbot.id,
        type: 'suggestions',
        model: suggestionsResult.model,
        usage: suggestionsResult.usage,
      })
    }

    return NextResponse.json(
      {
        message: {
          id: assistantMessage.id,
          content: response.content,
          sources: response.sources,
          confidence: response.confidence,
          confidenceScore: response.confidenceScore,
          suggestions: suggestionsResult?.suggestions ?? [],
        },
      },
      { headers: corsHeaders }
    )
  } catch (error) {
    const unavailable = await providerErrorResponse(error, pending)
    if (unavailable) return unavailable
    const fallbackHeaders = pending?.headers ?? getCorsHeaders(origin)
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid input', details: error.issues },
        { status: 400, headers: fallbackHeaders }
      )
    }
    logger.error('Chat error', { error: String(error) })
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: fallbackHeaders }
    )
  }
}
