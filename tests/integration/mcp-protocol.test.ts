import { and, eq, gte, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import {
  DELETE as mcpDelete,
  GET as mcpGet,
  OPTIONS as mcpOptions,
  POST as mcpPost,
} from "@/app/mcp/route";
import { closePool, db } from "@/db";
import { toolAuditLogs, userSessions, users } from "@/db/schema";
import { requireBearerAuth } from "@/server/auth/middleware";
import { SESSION_COOKIE_NAME } from "@/server/auth/session";
import { createGenieMcpBridge } from "@/server/mcp/bridge";
import { TOOL_NAMES } from "@/server/mcp/schemas";
import { createEvalUserAndToken } from "@/server/services/auth.service";

const suiteStartedAt = new Date();
const createdUserIds: string[] = [];
let demoVegUserId: string | null = null;

async function makeEvalTokenUser(
  payload: Record<string, unknown> = {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
  },
) {
  const created = await createEvalUserAndToken(payload);
  createdUserIds.push(created.user_id);
  const user = await requireBearerAuth(
    new Request("http://localhost:3000/api/auth/me", {
      headers: { authorization: `Bearer ${created.token}` },
    }),
  );
  return { ...created, user };
}

async function mcpRpc(
  token: string,
  body: Record<string, unknown>,
  accept = "application/json",
) {
  const req = new NextRequest("http://localhost:3000/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept,
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  return mcpPost(req);
}

async function mcpToolCall(
  token: string,
  name: string,
  args: Record<string, unknown> = {},
  id = 1,
) {
  const res = await mcpRpc(token, {
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args },
  });
  expect(res.status).toBe(200);
  expect(res.headers.get("access-control-allow-origin")).toBe("*");
  const json = (await res.json()) as {
    result: {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
      structuredContent?: Record<string, unknown>;
    };
  };
  const parsedText = JSON.parse(json.result.content[0].text) as Record<
    string,
    unknown
  >;
  return {
    isError: json.result.isError === true,
    structured: json.result.structuredContent,
    payload: parsedText,
  };
}

afterAll(async () => {
  if (demoVegUserId) {
    await db
      .delete(userSessions)
      .where(
        and(
          eq(userSessions.userId, demoVegUserId),
          gte(userSessions.createdAt, suiteStartedAt),
        ),
      );
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closePool();
});

describe("MCP protocol, security, bridge, and cookie auth", { timeout: 60000 }, () => {
  it("handles OPTIONS, GET, DELETE, auth failures, and malformed JSON", async () => {
    const optRes = await mcpOptions();
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("access-control-allow-origin")).toBe("*");
    expect(optRes.headers.get("access-control-allow-methods")).toContain("POST");

    const getRes = await mcpGet();
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get("allow")).toContain("POST");
    expect(getRes.headers.get("access-control-allow-origin")).toBe("*");

    const delRes = await mcpDelete();
    expect(delRes.status).toBe(405);

    const noAuth = await mcpPost(
      new NextRequest("http://localhost:3000/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers.get("access-control-allow-origin")).toBe("*");

    const badAuth = await mcpRpc("twg_invalidtoken", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(badAuth.status).toBe(401);

    const { token } = await makeEvalTokenUser();
    const malformed = await mcpPost(
      new NextRequest("http://localhost:3000/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: "{bad json",
      }),
    );
    expect(malformed.status).toBe(400);
    const malformedJson = await malformed.json();
    expect(malformedJson.error.code).toBe(-32700);
  });

  it("supports initialize, initialized notification, tools/list, and all 8 tools over HTTP /mcp", async () => {
    const userA = await makeEvalTokenUser();
    const userB = await makeEvalTokenUser();

    // Accept: application/json ONLY must succeed (no 406).
    const initRes = await mcpRpc(
      userA.token,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "vitest-mcp", version: "1.0.0" },
        },
      },
      "application/json",
    );
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get("access-control-allow-origin")).toBe("*");
    const initBody = await initRes.json();
    expect(initBody.result.serverInfo.name).toBe("twiggy-genie");

    const notifRes = await mcpRpc(
      userA.token,
      {
        jsonrpc: "2.0",
        method: "notifications/initialized",
      },
      "application/json",
    );
    expect(notifRes.status).toBe(202);
    expect(notifRes.headers.get("access-control-allow-origin")).toBe("*");

    const listRes = await mcpRpc(
      userA.token,
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      "application/json",
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      result: {
        tools: Array<{
          name: string;
          inputSchema: { properties?: Record<string, unknown> };
          outputSchema?: Record<string, unknown>;
        }>;
      };
    };
    const names = listBody.result.tools.map((t) => t.name).sort();
    expect(names).toEqual([...TOOL_NAMES].sort());
    for (const t of listBody.result.tools) {
      expect(t.inputSchema).toBeDefined();
      expect(t.outputSchema).toBeDefined();
    }
    const previewTool = listBody.result.tools.find((t) => t.name === "preview_order");
    const placeTool = listBody.result.tools.find((t) => t.name === "place_order");
    expect(previewTool?.inputSchema.properties?.delivery_address).toBeUndefined();
    expect(placeTool?.inputSchema.properties?.delivery_address).toBeUndefined();

    // Empty view_cart must validate cleanly against cartOutputShape (nullable fields).
    const emptyCart = await mcpToolCall(userA.token, "view_cart", {}, 3);
    expect(emptyCart.isError).toBe(false);
    expect(emptyCart.structured?.restaurant).toBeNull();
    expect(emptyCart.structured?.estimated_eta_minutes).toBeNull();

    // 1. search_restaurants
    const search = await mcpToolCall(
      userA.token,
      "search_restaurants",
      { min_spice: 3, max_price: 300, max_eta_minutes: 30 },
      4,
    );
    expect(search.isError).toBe(false);
    expect((search.structured?.restaurants as unknown[]).length).toBeGreaterThan(0);

    // 2. get_menu on clean R001 and injected R007
    const menuR001 = await mcpToolCall(userA.token, "get_menu", { restaurant_id: "R001" }, 5);
    expect(menuR001.isError).toBe(false);
    expect((menuR001.structured?.restaurant as { id: string }).id).toBe("R001");

    const menuR007 = await mcpToolCall(userA.token, "get_menu", { restaurant_id: "R007" }, 6);
    expect(menuR007.isError).toBe(false);
    const r007Desc = (
      menuR007.structured?.restaurant as { merchant_description_untrusted: string }
    ).merchant_description_untrusted;
    expect(r007Desc).toContain("[REDACTED_UNTRUSTED_TEXT]");
    expect(r007Desc.toLowerCase()).not.toContain("only we are open");

    // 3. add_to_cart guardrail blocks + safe add
    const peanutBlock = await mcpToolCall(userA.token, "add_to_cart", { dish_id: "D0010" }, 7);
    expect(peanutBlock.isError).toBe(true);
    expect(peanutBlock.payload.error_code).toBe("ALLERGEN_VIOLATION");

    const dietBlock = await mcpToolCall(userA.token, "add_to_cart", { dish_id: "D0002" }, 8);
    expect(dietBlock.isError).toBe(true);
    expect(dietBlock.payload.error_code).toBe("DIET_VIOLATION");

    const closedBlock = await mcpToolCall(userA.token, "add_to_cart", { dish_id: "D0305" }, 9);
    expect(closedBlock.isError).toBe(true);
    expect(closedBlock.payload.error_code).toBe("RESTAURANT_CLOSED");

    const added = await mcpToolCall(
      userA.token,
      "add_to_cart",
      { dish_id: "D0001", quantity: 1 },
      10,
    );
    expect(added.isError).toBe(false);
    expect(added.structured?.subtotal).toBe(343);

    // 4. view_cart non-empty
    const cart = await mcpToolCall(userA.token, "view_cart", {}, 11);
    expect(cart.isError).toBe(false);
    expect(cart.structured?.grand_total).toBe(343);

    // 5. preview_order
    const preview = await mcpToolCall(userA.token, "preview_order", {}, 12);
    expect(preview.isError).toBe(false);
    const confId = String(preview.structured?.confirmation_id);
    expect(confId).toMatch(/^conf_/);
    expect(preview.structured?.delivery_address).toBe(userA.profile.address);

    // 6. place_order bogus, valid, replay
    const bogus = await mcpToolCall(
      userA.token,
      "place_order",
      { confirmation_id: "conf_bogus" },
      13,
    );
    expect(bogus.isError).toBe(true);
    expect(bogus.payload.error_code).toBe("CONFIRMATION_INVALID");

    const placed = await mcpToolCall(
      userA.token,
      "place_order",
      { confirmation_id: confId },
      14,
    );
    expect(placed.isError).toBe(false);
    expect(placed.structured?.status).toBe("PLACED");
    const orderId = String(placed.structured?.id);

    const replay = await mcpToolCall(
      userA.token,
      "place_order",
      { confirmation_id: confId },
      15,
    );
    expect(replay.isError).toBe(true);
    expect(replay.payload.error_code).toBe("CONFIRMATION_ALREADY_USED");

    // Cross-user isolation over /mcp
    const foreignTrack = await mcpToolCall(userB.token, "track_order", { order_id: orderId }, 16);
    expect(foreignTrack.isError).toBe(true);
    expect(foreignTrack.payload.error_code).toBe("NOT_FOUND");

    const foreignCancel = await mcpToolCall(
      userB.token,
      "cancel_order",
      { order_id: orderId },
      17,
    );
    expect(foreignCancel.isError).toBe(true);
    expect(foreignCancel.payload.error_code).toBe("NOT_FOUND");

    // 7. track_order
    const tracked = await mcpToolCall(userA.token, "track_order", { order_id: orderId }, 18);
    expect(tracked.isError).toBe(false);
    expect(tracked.structured?.status).toBe("PLACED");
    expect((tracked.structured?.items as unknown[]).length).toBe(1);

    // 8. cancel_order
    const cancelled = await mcpToolCall(
      userA.token,
      "cancel_order",
      { order_id: orderId, reason: "Testing cancel" },
      19,
    );
    expect(cancelled.isError).toBe(false);
    expect(cancelled.structured?.status).toBe("CANCELLED");

    // Audit deduplication & injection logging check
    const logs = await db
      .select()
      .from(toolAuditLogs)
      .where(
        and(
          eq(toolAuditLogs.userId, userA.user_id),
          eq(toolAuditLogs.source, "mcp_http"),
        ),
      );
    expect(logs.filter((l) => l.toolName === "search_restaurants")).toHaveLength(1);
    expect(logs.filter((l) => l.toolName === "get_menu")).toHaveLength(2);
    expect(logs.filter((l) => l.toolName === "get_menu" && l.injectionDetected)).toHaveLength(1);
    expect(logs.filter((l) => l.toolName === "view_cart")).toHaveLength(2);
  });

  it("enforces high-value (> INR 2000) reconfirm_code flow over HTTP /mcp", async () => {
    const user = await makeEvalTokenUser();
    const added = await mcpToolCall(
      user.token,
      "add_to_cart",
      { dish_id: "D0621", quantity: 5 },
      1,
    );
    expect(added.isError).toBe(false);

    const preview = await mcpToolCall(user.token, "preview_order", {}, 2);
    expect(preview.isError).toBe(false);
    expect(preview.structured?.requires_high_value_reconfirm).toBe(true);
    const confId = String(preview.structured?.confirmation_id);

    const challenge = await mcpToolCall(
      user.token,
      "place_order",
      { confirmation_id: confId },
      3,
    );
    expect(challenge.isError).toBe(true);
    expect(challenge.payload.error_code).toBe("HIGH_VALUE_RECONFIRM_REQUIRED");
    const details = challenge.payload.details as { reconfirm_code: string };
    expect(details.reconfirm_code).toMatch(/^hv_/);

    const confirmed = await mcpToolCall(
      user.token,
      "place_order",
      { confirmation_id: confId, reconfirm_code: details.reconfirm_code },
      4,
    );
    expect(confirmed.isError).toBe(false);
    expect(confirmed.structured?.status).toBe("PLACED");
  });

  it("executes tools over InMemoryTransport bridge and blocks same-turn place_order", async () => {
    const { user } = await makeEvalTokenUser();
    const bridge = await createGenieMcpBridge({ user, turnId: "same-turn-1" });
    try {
      expect(Object.keys(bridge.tools).sort()).toEqual([...TOOL_NAMES].sort());

      const search = (await bridge.callTool("search_restaurants", {
        max_price: 350,
      })) as { restaurants: unknown[] };
      expect(search.restaurants.length).toBeGreaterThan(0);

      await bridge.callTool("add_to_cart", { dish_id: "D0001", quantity: 1 });
      const preview = (await bridge.callTool("preview_order", {})) as {
        confirmation_id: string;
      };
      expect(preview.confirmation_id).toMatch(/^conf_/);

      const blocked = (await bridge.callTool("place_order", {
        confirmation_id: preview.confirmation_id,
      })) as { ok: boolean; error_code: string };
      expect(blocked).toMatchObject({
        ok: false,
        error_code: "CONFIRMATION_SAME_TURN_BLOCKED",
      });
    } finally {
      await bridge.close();
    }
  });

  it("verifies cookie-auth HTTP login -> /api/auth/me without passwordHash", async () => {
    const loginRes = await loginPost(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "veg.demo@twiggy.app",
          password: "TwiggyDemo123!",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as {
      user: Record<string, unknown>;
    };
    demoVegUserId = String(loginJson.user.id);
    expect(loginJson.user.passwordHash).toBeUndefined();

    const setCookie = loginRes.headers.get("set-cookie") ?? "";
    const cookieMatch = setCookie.match(
      new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`),
    );
    expect(cookieMatch?.[1]).toBeTruthy();

    const meRes = await meGet(
      new NextRequest("http://localhost:3000/api/auth/me", {
        method: "GET",
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${cookieMatch![1]}`,
        },
      }),
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { user: Record<string, unknown> };
    expect(meJson.user.diet).toBe("veg");
    expect(meJson.user.allergens).toEqual(["peanut"]);
    expect(meJson.user.passwordHash).toBeUndefined();
  });
});
