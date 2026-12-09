import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { runAssistantTurn } from '@/lib/assistant/agent';
import { runWithRequestPeriod } from '@/lib/assistant/tool-utils';
import { getPeriodIdFromHeaders } from '@/lib/period-resolver';
import { PROPOSE_SAVINGS_TOOL_NAME } from '@/lib/assistant/tools-simulation';
import type { AssistantMessage, StreamingEvent } from '@/types/assistant';

/**
 * POST /api/assistant/conversations/[id]/messages
 *
 * Body: { content: string, context?: { simulationId?: number } }
 *
 * Appends the user message to the conversation, runs the agent, and streams
 * events back as newline-delimited JSON (NDJSON). On completion, the final
 * assistant message is persisted.
 *
 * Stream event shapes (each line is one JSON object):
 *   { "type": "message_start" }
 *   { "type": "text_delta", "payload": { "text": "..." } }
 *   { "type": "thinking_delta", "payload": { "text": "..." } }
 *   { "type": "tool_call", "payload": { "tool": "...", "input": {...} } }
 *   { "type": "tool_result", "payload": { "tool": "...", "ok": true, "output": {...} } }
 *   { "type": "message_end", "payload": { "assistant_message_id": "..." } }
 *   { "type": "error", "payload": { "message": "..." } }
 *
 * `thinking_delta` only appears when the active provider/model emits
 * reasoning — Claude extended thinking (Anthropic protocol, when enabled) or
 * `reasoning_content` from reasoning models on the OpenAI protocol. Clients
 * must treat its absence as normal.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

function sendEvent(encoder: TextEncoder, event: StreamingEvent): Uint8Array {
  return encoder.encode(JSON.stringify(event) + '\n');
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const { id: conversationId } = await params;

  let body: { content?: string; context?: { simulationId?: unknown } };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const content = (body?.content || '').trim();
  if (!content) {
    return Response.json({ error: 'content requerido' }, { status: 400 });
  }

  // Optional page context: the simulation the user is viewing. Resolved
  // server-side so the client cannot scope tools to a nonexistent simulation.
  let context: { simulationId?: number; simulationName?: string } | undefined;
  const rawSimulationId = Number(body?.context?.simulationId);
  if (Number.isInteger(rawSimulationId) && rawSimulationId > 0) {
    const [simulation] = await sql`
      SELECT id, name FROM simulations WHERE id = ${rawSimulationId}
    `;
    if (simulation) {
      context = {
        simulationId: rawSimulationId,
        simulationName: (simulation as any).name,
      };
    }
  }

  // Verify conversation exists
  const [conversation] = await sql`
    SELECT id, title FROM assistant_conversations WHERE id = ${conversationId}
  `;
  if (!conversation) {
    return Response.json(
      { error: 'Conversación no encontrada' },
      { status: 404 }
    );
  }

  // Persist the user message
  const userMessageId = crypto.randomUUID();
  await sql`
    INSERT INTO assistant_messages (id, conversation_id, role, content)
    VALUES (${userMessageId}, ${conversationId}, 'user', ${content})
  `;

  // Auto-title the conversation if it's still the default and this is the first user message
  if ((conversation as any).title === 'Nueva conversación') {
    const autoTitle =
      content.length > 50 ? content.slice(0, 47) + '…' : content;
    await sql`
      UPDATE assistant_conversations
      SET title = ${autoTitle}, updated_at = NOW()
      WHERE id = ${conversationId} AND title = 'Nueva conversación'
    `;
  }

  // Fetch full history (including the message we just inserted) for the agent
  const historyRows = await sql`
    SELECT id, conversation_id, role, content, tool_data, created_at
    FROM assistant_messages
    WHERE conversation_id = ${conversationId}
    ORDER BY created_at ASC
  `;
  const history = historyRows as unknown as AssistantMessage[];

  const encoder = new TextEncoder();
  const abortController = new AbortController();

  // Tools resolve "the active period" to this client's X-Period-Id.
  const requestPeriodId = getPeriodIdFromHeaders(request.headers);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      return runWithRequestPeriod(requestPeriodId, () => runTurn(controller));
    },
    cancel() {
      abortController.abort();
    },
  });

  async function runTurn(
    controller: ReadableStreamDefaultController<Uint8Array>
  ) {
    controller.enqueue(sendEvent(encoder, { type: 'message_start' }));

    let assistantText = '';
    const proposals: unknown[] = [];
    try {
      for await (const event of runAssistantTurn({
        history: history.slice(0, -1), // exclude the just-added user message; agent adds it itself
        userMessage: content,
        abortController,
        context,
      })) {
        if (event.type === 'text_delta') {
          assistantText += event.text;
          controller.enqueue(
            sendEvent(encoder, {
              type: 'text_delta',
              payload: { text: event.text },
            })
          );
        } else if (event.type === 'thinking_delta') {
          controller.enqueue(
            sendEvent(encoder, {
              type: 'thinking_delta',
              payload: { text: event.text },
            })
          );
        } else if (event.type === 'tool_call') {
          controller.enqueue(
            sendEvent(encoder, {
              type: 'tool_call',
              payload: { tool: event.tool, input: event.input },
            })
          );
        } else if (event.type === 'tool_result') {
          if (
            event.tool === PROPOSE_SAVINGS_TOOL_NAME &&
            event.ok &&
            (event.output as any)?.changes?.length > 0
          ) {
            proposals.push(event.output);
          }
          controller.enqueue(
            sendEvent(encoder, {
              type: 'tool_result',
              payload: {
                tool: event.tool,
                ok: event.ok,
                output: event.output,
              },
            })
          );
        } else if (event.type === 'final') {
          assistantText = event.text || assistantText;
        } else if (event.type === 'error') {
          controller.enqueue(
            sendEvent(encoder, {
              type: 'error',
              payload: { message: event.message },
            })
          );
        }
      }

      // Persist the assistant message
      const assistantMessageId = crypto.randomUUID();
      if (assistantText.trim()) {
        const toolData =
          proposals.length > 0 ? JSON.stringify({ proposals }) : null;
        await sql`
            INSERT INTO assistant_messages (id, conversation_id, role, content, tool_data)
            VALUES (${assistantMessageId}, ${conversationId}, 'assistant', ${assistantText}, ${toolData}::jsonb)
          `;
        await sql`
            UPDATE assistant_conversations SET updated_at = NOW() WHERE id = ${conversationId}
          `;
        controller.enqueue(
          sendEvent(encoder, {
            type: 'message_end',
            payload: {
              assistant_message_id: assistantMessageId,
              proposals,
            },
          })
        );
      } else {
        controller.enqueue(
          sendEvent(encoder, { type: 'message_end', payload: {} })
        );
      }
    } catch (err) {
      controller.enqueue(
        sendEvent(encoder, {
          type: 'error',
          payload: { message: (err as Error).message },
        })
      );
    } finally {
      controller.close();
    }
  }

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
