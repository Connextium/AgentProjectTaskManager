import { defineChannel, GET, POST, SessionStrandedError } from "eve/channels";
import { parseAnswers } from "eve/client";
import { SessionNotActiveError, type Delivery } from "eve/sessions";
import { authorizeProjectRequest } from "../../src/actor.js";

const conversationIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxBodyBytes = 64 * 1024;
const maxMessageLength = 8_000;
const apiRoot = "/eve/v1/projects/:conversationId";
const privateHeaders = { "Cache-Control": "no-store" };

function jsonError(status: number, error: string) {
  const headers = new Headers(privateHeaders);
  if (status === 401) headers.set("WWW-Authenticate", "Bearer");
  return Response.json({ error }, { status, headers });
}

async function authorizeConversation(request: Request, conversationId?: string) {
  const auth = await authorizeProjectRequest(request);
  if (!auth) return jsonError(401, "A valid project access token is required.");
  if (!conversationId || !conversationIdPattern.test(conversationId)) {
    return jsonError(400, "Conversation ID must be a UUID.");
  }

  const address = JSON.stringify([auth.issuer, auth.principalId, conversationId.toLowerCase()]);
  return { auth, address };
}

async function readJsonObject(request: Request): Promise<Record<string, unknown> | Response> {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    return jsonError(415, "Content-Type must be application/json.");
  }
  if (!request.body) return jsonError(400, "A JSON object is required.");

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let bytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel().catch(() => undefined);
        return jsonError(413, "The request body is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }

    const body: unknown = JSON.parse(text + decoder.decode());
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    return jsonError(400, "The request body must be valid JSON.");
  } finally {
    reader.releaseLock();
  }

  return jsonError(400, "A JSON object is required.");
}

function conversationError(error: unknown) {
  if (SessionNotActiveError.is(error) || SessionStrandedError.is(error)) {
    return jsonError(409, "The conversation is no longer available. Send a new message to continue.");
  }
  throw error;
}

async function deliveryResponse(delivery: Delivery, request: Request) {
  const result = await delivery.result({ signal: request.signal });
  const body = result.status === "failed"
    ? { ...result, error: { code: result.error.code, message: "The agent could not complete this turn." } }
    : result;
  return Response.json(body, { headers: privateHeaders });
}

export default defineChannel({
  audience: () => "private",
  turnPolicy: "queue",
  routes: [
    POST(`${apiRoot}/message`, async (request, { from, params }) => {
      const conversation = await authorizeConversation(request, params.conversationId);
      if (conversation instanceof Response) return conversation;
      const body = await readJsonObject(request);
      if (body instanceof Response) return body;
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (Object.keys(body).length !== 1 || !message || message.length > maxMessageLength) {
        return jsonError(400, "Provide a message between 1 and 8,000 characters.");
      }

      try {
        const delivery = await from(conversation.address).send(message, { auth: conversation.auth });
        return await deliveryResponse(delivery, request);
      } catch (error) {
        return conversationError(error);
      }
    }),

    GET(`${apiRoot}/stream`, async (request, { params, resolveSession }) => {
      const conversation = await authorizeConversation(request, params.conversationId);
      if (conversation instanceof Response) return conversation;

      const query = new URL(request.url).searchParams;
      const startIndexText = query.get("startIndex") ?? "0";
      const startIndex = Number(startIndexText);
      const follow = query.get("follow") ?? "false";
      if (!/^\d+$/.test(startIndexText) || !Number.isSafeInteger(startIndex) || !["true", "false"].includes(follow)) {
        return jsonError(400, "Use a nonnegative startIndex and set follow to true or false.");
      }

      try {
        const session = await resolveSession(conversation.address);
        if (!session) return jsonError(404, "Conversation not found.");
        const iterator = session.stream({ startIndex, follow: follow === "true", signal: request.signal })[Symbol.asyncIterator]();
        const first = await iterator.next();
        let pendingFirst = true;
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async pull(controller) {
            const item = pendingFirst ? first : await iterator.next();
            pendingFirst = false;
            if (item.done) controller.close();
            else controller.enqueue(encoder.encode(JSON.stringify(item.value) + "\n"));
          },
          async cancel() {
            await iterator.return?.();
          },
        });
        return new Response(stream, {
          headers: { ...privateHeaders, "Content-Type": "application/x-ndjson; charset=utf-8" },
        });
      } catch (error) {
        return conversationError(error);
      }
    }),

    POST(`${apiRoot}/respond`, async (request, { from, params }) => {
      const conversation = await authorizeConversation(request, params.conversationId);
      if (conversation instanceof Response) return conversation;
      const body = await readJsonObject(request);
      if (body instanceof Response) return body;
      const { interactionId, optionId } = body;
      if (Object.keys(body).length !== 2 || typeof interactionId !== "string" || !interactionId.trim()
        || interactionId.length > 256 || typeof optionId !== "string" || !optionId.trim() || optionId.length > 256) {
        return jsonError(400, "Provide the interaction ID and an option ID from the pending approval.");
      }

      try {
        const answers = parseAnswers([{ interactionId, optionId }]);
        const delivery = await from(conversation.address).respond(answers, { auth: conversation.auth });
        return await deliveryResponse(delivery, request);
      } catch (error) {
        return conversationError(error);
      }
    }),
  ],
});
