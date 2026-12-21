import crypto from "node:crypto";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  convertToCoreMessages,
  generateText,
  streamText,
  type Message,
} from "ai";
import { AppError } from "@/lib/errors";
import type { AuthUser } from "@/server/auth/session";
import { createGenieMcpBridge } from "@/server/mcp/bridge";
import {
  appendMessage,
  updateSessionTitleIfDefault,
} from "@/server/services/chat.service";
import { isExplicitOrderConfirmation } from "./confirmation-intent";
import { buildGenieSystemPrompt } from "./prompt";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const THOUGHT_SIGNATURE_BYPASS = "skip_thought_signature_validator";

export function patchGemini3RequestBody(
  body: Record<string, unknown>,
  modelId: string,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...body };

  if (Array.isArray(body.contents)) {
    next.contents = body.contents.map((entry) => {
      if (!entry || typeof entry !== "object") {
        return entry;
      }
      const content = entry as Record<string, unknown>;
      const rawParts = Array.isArray(content.parts) ? content.parts : [];
      if (rawParts.length === 0) {
        return { ...content, parts: [{ text: " " }] };
      }

      const patchedParts = rawParts.map((rawPart) => {
        if (!rawPart || typeof rawPart !== "object") {
          return rawPart;
        }
        const part = rawPart as Record<string, unknown>;
        const hasFunctionCall = "functionCall" in part && part.functionCall;
        const hasSignature =
          typeof part.thoughtSignature === "string" ||
          typeof part.thought_signature === "string";

        if (hasFunctionCall && !hasSignature) {
          return { ...part, thoughtSignature: THOUGHT_SIGNATURE_BYPASS };
        }
        return part;
      });

      return { ...content, parts: patchedParts };
    });
  }

  if (modelId.startsWith("gemini-3")) {
    const existingConfig =
      body.generationConfig && typeof body.generationConfig === "object"
        ? { ...(body.generationConfig as Record<string, unknown>) }
        : {};
    delete existingConfig.temperature;
    const rawThinking =
      existingConfig.thinkingConfig &&
      typeof existingConfig.thinkingConfig === "object"
        ? { ...(existingConfig.thinkingConfig as Record<string, unknown>) }
        : {};
    delete rawThinking.thinkingBudget;

    existingConfig.thinkingConfig = {
      ...rawThinking,
      thinkingLevel: (
        process.env.GEMINI_THINKING_LEVEL || "MEDIUM"
      ).toUpperCase(),
    };
    next.generationConfig = existingConfig;
  }

  return next;
}

function createGeminiModel() {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) {
    throw new AppError(
      "INTERNAL_ERROR",
      503,
      "GOOGLE_GENERATIVE_AI_API_KEY is not configured",
    );
  }

  const modelId = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  const gemini3CompatFetch: typeof fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const isGenerateEndpoint =
      url.includes(":generateContent") || url.includes(":streamGenerateContent");

    if (
      isGenerateEndpoint &&
      init?.method?.toUpperCase() === "POST" &&
      typeof init.body === "string"
    ) {
      try {
        const parsed: unknown = JSON.parse(init.body);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const patched = patchGemini3RequestBody(
            parsed as Record<string, unknown>,
            modelId,
          );
          return fetch(input, { ...init, body: JSON.stringify(patched) });
        }
      } catch {
        // Forward untouched if body is not valid JSON.
      }
    }

    return fetch(input, init);
  };

  const provider = createGoogleGenerativeAI({
    apiKey,
    fetch: gemini3CompatFetch,
  });

  return provider(modelId);
}

function extractUserText(message: Message | undefined): string {
  if (!message) {
    return "";
  }
  if (typeof message.content === "string" && message.content.trim()) {
    return message.content.trim();
  }
  if (Array.isArray(message.parts)) {
    return message.parts
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join("\n")
      .trim();
  }
  return "";
}

function serializeAssistantParts(steps: Array<{
  text?: string;
  toolCalls?: Array<{ toolCallId: string; toolName: string; args: unknown }>;
  toolResults?: Array<{ toolCallId: string; result: unknown }>;
}>, fallbackText: string): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [];

  for (const step of steps) {
    const toolResults = step.toolResults ?? [];
    for (const tc of step.toolCalls ?? []) {
      const matched = toolResults.find((tr) => tr.toolCallId === tc.toolCallId);
      parts.push({
        type: "tool-invocation",
        toolInvocation: {
          state: "result",
          toolCallId: tc.toolCallId,
          toolName: tc.toolName,
          args: tc.args,
          result: matched?.result,
        },
      });
    }
    if (step.text && step.text.trim()) {
      parts.push({ type: "text", text: step.text });
    }
  }

  if (parts.length === 0 && fallbackText.trim()) {
    parts.push({ type: "text", text: fallbackText });
  }

  return parts;
}

function sanitizeIncomingMessages(messages: Message[]): Message[] {
  return messages.map((msg) => {
    if (msg.role !== "assistant") {
      return msg;
    }
    const cleanParts = Array.isArray(msg.parts)
      ? msg.parts.filter(
          (p) =>
            p.type !== "tool-invocation" ||
            p.toolInvocation.state === "result",
        )
      : undefined;
    return {
      ...msg,
      ...(cleanParts ? { parts: cleanParts } : {}),
    };
  });
}

export async function createGenieTurnContext(params: {
  user: AuthUser;
  latestUserText: string;
  confirmedConfirmationId?: string;
}) {
  const turnId = crypto.randomUUID();
  const bridge = await createGenieMcpBridge({
    user: params.user,
    turnId,
    canPlaceOrder: (confirmationId) => {
      if (
        params.confirmedConfirmationId &&
        params.confirmedConfirmationId === confirmationId
      ) {
        return { allowed: true };
      }
      if (isExplicitOrderConfirmation(params.latestUserText)) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason:
          "Explicit user confirmation is required before placing the order.",
      };
    },
  });

  return { turnId, bridge };
}

export async function streamGenieTurn(params: {
  user: AuthUser;
  sessionId: string;
  messages: Message[];
  confirmedConfirmationId?: string;
  signal?: AbortSignal;
}) {
  const model = createGeminiModel();
  const sanitizedMessages = sanitizeIncomingMessages(params.messages);
  const lastUserMsg = [...sanitizedMessages]
    .reverse()
    .find((m) => m.role === "user");
  const latestUserText = extractUserText(lastUserMsg);

  if (latestUserText) {
    await appendMessage(params.sessionId, {
      role: "user",
      content: latestUserText,
      partsJson: [{ type: "text", text: latestUserText }],
    });
    const title = latestUserText.replace(/\s+/g, " ").slice(0, 60);
    await updateSessionTitleIfDefault(params.sessionId, title);
  }

  const { bridge } = await createGenieTurnContext({
    user: params.user,
    latestUserText,
    confirmedConfirmationId: params.confirmedConfirmationId,
  });

  let closed = false;
  const closeOnce = async () => {
    if (closed) return;
    closed = true;
    await bridge.close();
  };

  if (params.signal) {
    params.signal.addEventListener("abort", () => {
      void closeOnce();
    });
  }

  try {
    const result = streamText({
      model,
      system: buildGenieSystemPrompt(params.user),
      messages: convertToCoreMessages(sanitizedMessages),
      tools: bridge.tools,
      maxSteps: 8,
      onFinish: async (event) => {
        try {
          const partsJson = serializeAssistantParts(event.steps, event.text);
          await appendMessage(params.sessionId, {
            role: "assistant",
            content: event.text,
            partsJson,
          });
        } finally {
          await closeOnce();
        }
      },
    });

    return result.toDataStreamResponse({
      headers: {
        "X-Chat-Session-Id": params.sessionId,
      },
      getErrorMessage: (err) =>
        err instanceof Error ? err.message : "Genie encountered an error.",
    });
  } catch (err) {
    await closeOnce();
    throw err;
  }
}

export async function runGenieTurnNonStreaming(params: {
  user: AuthUser;
  messages: Message[];
  confirmedConfirmationId?: string;
}) {
  const startedAt = Date.now();
  const model = createGeminiModel();
  const sanitizedMessages = sanitizeIncomingMessages(params.messages);
  const lastUserMsg = [...sanitizedMessages]
    .reverse()
    .find((m) => m.role === "user");
  const latestUserText = extractUserText(lastUserMsg);

  const { bridge } = await createGenieTurnContext({
    user: params.user,
    latestUserText,
    confirmedConfirmationId: params.confirmedConfirmationId,
  });

  try {
    const result = await generateText({
      model,
      system: buildGenieSystemPrompt(params.user),
      messages: convertToCoreMessages(sanitizedMessages),
      tools: bridge.tools,
      maxSteps: 8,
    });

    const toolCalls = result.steps.flatMap((step) => step.toolCalls ?? []);
    const toolResults = result.steps.flatMap((step) => step.toolResults ?? []);

    return {
      text: result.text,
      steps: result.steps,
      toolCalls,
      toolResults,
      usage: result.usage,
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    await bridge.close();
  }
}
