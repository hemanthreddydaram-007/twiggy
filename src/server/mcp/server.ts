import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AppError, toMcpToolError } from "@/lib/errors";
import type { AuthUser } from "@/server/auth/session";
import { logToolAudit } from "@/server/services/audit.service";
import { addToCart, viewCart } from "@/server/services/cart.service";
import { getMenu, searchRestaurants } from "@/server/services/catalog.service";
import {
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
} from "@/server/services/order.service";
import {
  addToCartInputShape,
  cancelOrderInputShape,
  cartOutputShape,
  getMenuInputShape,
  getMenuOutputShape,
  orderOutputShape,
  placeOrderInputShape,
  previewOrderInputShape,
  previewOrderOutputShape,
  searchRestaurantsInputShape,
  searchRestaurantsOutputShape,
  TOOL_DESCRIPTIONS,
  trackOrderInputShape,
  type TwiggyToolName,
  viewCartInputShape,
} from "./schemas";

export interface TwiggyMcpContext {
  user: AuthUser;
  source: "mcp_http" | "genie";
  turnId?: string;
}

// Tools that log to tool_audit_logs inside their Milestone 2 service (avoids duplicate rows).
const PRE_SERVICE_VALIDATION_TOOLS = new Set<TwiggyToolName>([
  "search_restaurants",
  "add_to_cart",
]);

async function executeAuditedTool<T extends Record<string, unknown>>(
  ctx: TwiggyMcpContext,
  toolName: TwiggyToolName,
  fn: () => Promise<T>,
) {
  const startedAt = Date.now();
  const auditInWrapper = toolName === "view_cart";

  try {
    const data = await fn();
    if (auditInWrapper) {
      await logToolAudit({
        userId: ctx.user.id,
        source: ctx.source,
        toolName,
        status: "ok",
        injectionDetected: false,
        latencyMs: Date.now() - startedAt,
      });
    }
    return {
      content: [{ type: "text" as const, text: JSON.stringify(data) }],
      structuredContent: data,
    };
  } catch (err) {
    const isPreServiceValidation =
      PRE_SERVICE_VALIDATION_TOOLS.has(toolName) &&
      err instanceof AppError &&
      err.code === "VALIDATION_ERROR";

    if (auditInWrapper || isPreServiceValidation) {
      await logToolAudit({
        userId: ctx.user.id,
        source: ctx.source,
        toolName,
        status: err instanceof AppError ? "blocked" : "error",
        errorCode: err instanceof AppError ? err.code : "INTERNAL_ERROR",
        injectionDetected: false,
        latencyMs: Date.now() - startedAt,
      });
    }
    return toMcpToolError(err);
  }
}

export function createTwiggyMcpServer(ctx: TwiggyMcpContext): McpServer {
  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      description: TOOL_DESCRIPTIONS.search_restaurants,
      inputSchema: searchRestaurantsInputShape,
      outputSchema: searchRestaurantsOutputShape,
    },
    async (args) =>
      executeAuditedTool(ctx, "search_restaurants", () =>
        searchRestaurants(ctx.user, args, ctx.source),
      ),
  );

  server.registerTool(
    "get_menu",
    {
      description: TOOL_DESCRIPTIONS.get_menu,
      inputSchema: getMenuInputShape,
      outputSchema: getMenuOutputShape,
    },
    async ({ restaurant_id, ...filters }) =>
      executeAuditedTool(ctx, "get_menu", () =>
        getMenu(ctx.user, restaurant_id, filters, ctx.source),
      ),
  );

  server.registerTool(
    "add_to_cart",
    {
      description: TOOL_DESCRIPTIONS.add_to_cart,
      inputSchema: addToCartInputShape,
      outputSchema: cartOutputShape,
    },
    async (args) =>
      executeAuditedTool(ctx, "add_to_cart", () =>
        addToCart(ctx.user, args, ctx.source),
      ),
  );

  server.registerTool(
    "view_cart",
    {
      description: TOOL_DESCRIPTIONS.view_cart,
      inputSchema: viewCartInputShape,
      outputSchema: cartOutputShape,
    },
    async () =>
      executeAuditedTool(ctx, "view_cart", () => viewCart(ctx.user)),
  );

  server.registerTool(
    "preview_order",
    {
      description: TOOL_DESCRIPTIONS.preview_order,
      inputSchema: previewOrderInputShape,
      outputSchema: previewOrderOutputShape,
    },
    async (args) =>
      executeAuditedTool(ctx, "preview_order", () =>
        previewOrder(ctx.user, {
          ...args,
          turnId: ctx.turnId,
          source: ctx.source,
        }),
      ),
  );

  server.registerTool(
    "place_order",
    {
      description: TOOL_DESCRIPTIONS.place_order,
      inputSchema: placeOrderInputShape,
      outputSchema: orderOutputShape,
    },
    async (args) =>
      executeAuditedTool(ctx, "place_order", () =>
        placeOrder(ctx.user, {
          ...args,
          turnId: ctx.turnId,
          source: ctx.source,
        }),
      ),
  );

  server.registerTool(
    "track_order",
    {
      description: TOOL_DESCRIPTIONS.track_order,
      inputSchema: trackOrderInputShape,
      outputSchema: orderOutputShape,
    },
    async ({ order_id }) =>
      executeAuditedTool(ctx, "track_order", () =>
        trackOrder(ctx.user, order_id, ctx.source),
      ),
  );

  server.registerTool(
    "cancel_order",
    {
      description: TOOL_DESCRIPTIONS.cancel_order,
      inputSchema: cancelOrderInputShape,
      outputSchema: orderOutputShape,
    },
    async ({ order_id, reason }) =>
      executeAuditedTool(ctx, "cancel_order", () =>
        cancelOrder(ctx.user, order_id, reason, ctx.source),
      ),
  );

  return server;
}
