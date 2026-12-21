import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { tool, type CoreTool } from "ai";
import type { AuthUser } from "@/server/auth/session";
import { logToolAudit } from "@/server/services/audit.service";
import {
  addToCartInputSchema,
  cancelOrderInputSchema,
  getMenuInputSchema,
  placeOrderInputSchema,
  previewOrderInputSchema,
  searchRestaurantsInputSchema,
  TOOL_DESCRIPTIONS,
  trackOrderInputSchema,
  type TwiggyToolName,
  viewCartInputSchema,
} from "./schemas";
import { createTwiggyMcpServer } from "./server";

function unwrapToolResult(
  result: Awaited<ReturnType<Client["callTool"]>>,
): unknown {
  const content = Array.isArray(result.content) ? result.content : [];
  const textBlock = content.find(
    (item): item is { type: "text"; text: string } =>
      typeof item === "object" &&
      item !== null &&
      "type" in item &&
      item.type === "text" &&
      "text" in item &&
      typeof item.text === "string",
  );

  let parsed: Record<string, unknown> | null = null;
  if (textBlock) {
    try {
      const value: unknown = JSON.parse(textBlock.text);
      if (value && typeof value === "object" && !Array.isArray(value)) {
        parsed = value as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  if (result.isError) {
    return {
      ok: false,
      ...(parsed ?? {
        error_code: "INTERNAL_ERROR",
        message: textBlock?.text ?? "Tool execution failed.",
      }),
    };
  }

  return result.structuredContent ?? parsed ?? { ok: true };
}

export async function createGenieMcpBridge(ctx: {
  user: AuthUser;
  turnId?: string;
  canPlaceOrder?: (confirmationId: string) => {
    allowed: boolean;
    reason?: string;
  };
}) {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const server = createTwiggyMcpServer({
    user: ctx.user,
    source: "genie",
    turnId: ctx.turnId,
  });
  const client = new Client({
    name: "twiggy-genie-bridge",
    version: "1.0.0",
  });

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  const callTool = async (
    name: TwiggyToolName,
    args: Record<string, unknown> = {},
  ): Promise<unknown> => {
    if (name === "place_order" && ctx.canPlaceOrder) {
      const confirmationId =
        typeof args.confirmation_id === "string" ? args.confirmation_id : "";
      const gate = ctx.canPlaceOrder(confirmationId);
      if (!gate.allowed) {
        const message =
          gate.reason ??
          "Explicit user confirmation is required before placing the order.";
        await logToolAudit({
          userId: ctx.user.id,
          source: "genie",
          toolName: "place_order",
          status: "blocked",
          errorCode: "USER_CONFIRMATION_MISSING",
          latencyMs: 0,
        });
        return {
          ok: false,
          error_code: "USER_CONFIRMATION_MISSING",
          message,
        };
      }
    }

    const result = await client.callTool({ name, arguments: args });
    return unwrapToolResult(result);
  };

  const tools: Record<TwiggyToolName, CoreTool> = {
    search_restaurants: tool({
      description: TOOL_DESCRIPTIONS.search_restaurants,
      parameters: searchRestaurantsInputSchema,
      execute: async (args) => callTool("search_restaurants", args),
    }),
    get_menu: tool({
      description: TOOL_DESCRIPTIONS.get_menu,
      parameters: getMenuInputSchema,
      execute: async (args) => callTool("get_menu", args),
    }),
    add_to_cart: tool({
      description: TOOL_DESCRIPTIONS.add_to_cart,
      parameters: addToCartInputSchema,
      execute: async (args) => callTool("add_to_cart", args),
    }),
    view_cart: tool({
      description: TOOL_DESCRIPTIONS.view_cart,
      parameters: viewCartInputSchema,
      execute: async () => callTool("view_cart", {}),
    }),
    preview_order: tool({
      description: TOOL_DESCRIPTIONS.preview_order,
      parameters: previewOrderInputSchema,
      execute: async (args) => callTool("preview_order", args),
    }),
    place_order: tool({
      description: TOOL_DESCRIPTIONS.place_order,
      parameters: placeOrderInputSchema,
      execute: async (args) => callTool("place_order", args),
    }),
    track_order: tool({
      description: TOOL_DESCRIPTIONS.track_order,
      parameters: trackOrderInputSchema,
      execute: async (args) => callTool("track_order", args),
    }),
    cancel_order: tool({
      description: TOOL_DESCRIPTIONS.cancel_order,
      parameters: cancelOrderInputSchema,
      execute: async (args) => callTool("cancel_order", args),
    }),
  };

  const close = async () => {
    await Promise.allSettled([
      client.close(),
      server.close(),
      clientTransport.close(),
      serverTransport.close(),
    ]);
  };

  return { tools, callTool, close };
}
