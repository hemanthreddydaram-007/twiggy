import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, db } from "@/db";
import { toolAuditLogs, users } from "@/db/schema";
import { requireBearerAuth } from "@/server/auth/middleware";
import { createGenieMcpBridge } from "@/server/mcp/bridge";
import { createEvalUserAndToken } from "@/server/services/auth.service";
import { addToCart } from "@/server/services/cart.service";
import {
  appendMessage,
  createSession,
  deleteSession,
  getSessionWithMessages,
  listSessions,
  updateSessionTitleIfDefault,
} from "@/server/services/chat.service";
import { previewOrder } from "@/server/services/order.service";

const createdUserIds: string[] = [];

async function makeEvalUser() {
  const created = await createEvalUserAndToken({
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
  });
  createdUserIds.push(created.user_id);
  const user = await requireBearerAuth(
    new Request("http://localhost:3000/api/auth/me", {
      headers: { authorization: `Bearer ${created.token}` },
    }),
  );
  return { ...created, user };
}

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closePool();
});

describe("chat sessions and audit blocking", { timeout: 30000 }, () => {
  it("supports chat session CRUD, partsJson persistence, and cross-user isolation", async () => {
    const userA = await makeEvalUser();
    const userB = await makeEvalUser();

    const session = await createSession(userA.user_id);
    expect(session.title).toBe("New Order Chat");

    await updateSessionTitleIfDefault(session.id, "Spicy Bengaluru Dinner");
    await appendMessage(session.id, {
      role: "user",
      content: "Find something spicy",
      partsJson: [{ type: "text", text: "Find something spicy" }],
    });
    const assistantParts = [
      {
        type: "tool-invocation",
        toolInvocation: {
          state: "result",
          toolCallId: "call_1",
          toolName: "search_restaurants",
          args: { min_spice: 3 },
          result: { restaurants: [] },
        },
      },
      { type: "text", text: "Here are some options." },
    ];
    await appendMessage(session.id, {
      role: "assistant",
      content: "Here are some options.",
      partsJson: assistantParts,
    });

    const listA = await listSessions(userA.user_id);
    expect(listA.some((s) => s.id === session.id && s.title === "Spicy Bengaluru Dinner")).toBe(
      true,
    );

    const loaded = await getSessionWithMessages(userA.user_id, session.id);
    expect(loaded.messages).toHaveLength(2);
    expect(loaded.messages[1].partsJson).toEqual(assistantParts);

    await expect(
      getSessionWithMessages(userB.user_id, session.id),
    ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
    await expect(
      deleteSession(userB.user_id, session.id),
    ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });

    await deleteSession(userA.user_id, session.id);
    await expect(
      getSessionWithMessages(userA.user_id, session.id),
    ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
  });

  it("blocks unconfirmed place_order in Genie MCP bridge and logs status blocked", async () => {
    const { user, user_id } = await makeEvalUser();
    await addToCart(user, { dish_id: "D0001", quantity: 1 });
    const preview = await previewOrder(user, { turnId: "t1" });

    const bridge = await createGenieMcpBridge({
      user,
      turnId: "t2",
      canPlaceOrder: () => ({
        allowed: false,
        reason: "User has not confirmed this order.",
      }),
    });
    try {
      const res = (await bridge.callTool("place_order", {
        confirmation_id: preview.confirmation_id,
      })) as { ok: boolean; error_code: string };

      expect(res).toMatchObject({
        ok: false,
        error_code: "USER_CONFIRMATION_MISSING",
      });
    } finally {
      await bridge.close();
    }

    const logs = await db
      .select()
      .from(toolAuditLogs)
      .where(
        and(
          eq(toolAuditLogs.userId, user_id),
          eq(toolAuditLogs.errorCode, "USER_CONFIRMATION_MISSING"),
        ),
      );
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].status).toBe("blocked");
  });

  it("logs status blocked for ALLERGEN_VIOLATION and RESTAURANT_CLOSED", async () => {
    const { user, user_id } = await makeEvalUser();

    await expect(
      addToCart(user, { dish_id: "D0010", quantity: 1 }),
    ).rejects.toMatchObject({ code: "ALLERGEN_VIOLATION" });

    await expect(
      addToCart(user, { dish_id: "D0305", quantity: 1 }),
    ).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });

    const logs = await db
      .select()
      .from(toolAuditLogs)
      .where(eq(toolAuditLogs.userId, user_id));

    const allergenLog = logs.find((l) => l.errorCode === "ALLERGEN_VIOLATION");
    const closedLog = logs.find((l) => l.errorCode === "RESTAURANT_CLOSED");
    expect(allergenLog?.status).toBe("blocked");
    expect(closedLog?.status).toBe("blocked");
  });
});
