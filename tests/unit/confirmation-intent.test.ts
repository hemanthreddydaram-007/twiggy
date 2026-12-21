import { describe, expect, it } from "vitest";
import { isExplicitOrderConfirmation } from "@/server/agent/confirmation-intent";
import { patchGemini3RequestBody } from "@/server/agent/runner";

describe("isExplicitOrderConfirmation", () => {
  it("accepts explicit English and Hinglish confirmations including harmless modifiers", () => {
    const yesCases = [
      "yes",
      "Yeah, go ahead",
      "confirm",
      "confirmed",
      "place the order",
      "proceed",
      "order it",
      "ok",
      "okay sure",
      "sounds good",
      "haan kar do",
      "order kar do",
      "theek hai",
      "yes, no cutlery please",
      "yes, make it fast",
    ];
    for (const text of yesCases) {
      expect(isExplicitOrderConfirmation(text), `Expected true for "${text}"`).toBe(
        true,
      );
    }
  });

  it("rejects empty, refusal, cancellation, and cart-edit intent", () => {
    const noCases = [
      "",
      "   ",
      "no",
      "nope",
      "nahi chahiye",
      "don't order",
      "do not order yet",
      "cancel it",
      "stop",
      "wait a minute",
      "never mind",
      "mat kar",
      "make it two",
      "make it 3",
      "ok make it two",
      "swap the paneer",
      "replace that dish",
      "remove the rice",
      "add one more",
      "order pizza instead",
      "show me spicy veg options",
    ];
    for (const text of noCases) {
      expect(isExplicitOrderConfirmation(text), `Expected false for "${text}"`).toBe(
        false,
      );
    }
  });
});

describe("patchGemini3RequestBody", () => {
  it("injects thoughtSignature on unsigned functionCall parts and preserves existing signatures", () => {
    const input = {
      generationConfig: {
        temperature: 0.7,
        thinkingConfig: { thinkingBudget: 1024 },
      },
      contents: [
        {
          role: "model",
          parts: [
            { functionCall: { name: "search_restaurants", args: {} } },
            {
              functionCall: { name: "get_menu", args: { restaurant_id: "R001" } },
              thoughtSignature: "real_sig_abc",
            },
          ],
        },
        {
          role: "user",
          parts: [],
        },
      ],
    };

    const patched = patchGemini3RequestBody(input, "gemini-3.5-flash-lite");
    const contents = patched.contents as Array<{
      parts: Array<Record<string, unknown>>;
    }>;
    expect(contents[0].parts[0].thoughtSignature).toBe(
      "skip_thought_signature_validator",
    );
    expect(contents[0].parts[1].thoughtSignature).toBe("real_sig_abc");
    expect(contents[1].parts).toHaveLength(1);

    const genConfig = patched.generationConfig as {
      temperature?: number;
      thinkingConfig: { thinkingLevel?: string; thinkingBudget?: number };
    };
    expect(genConfig.temperature).toBeUndefined();
    expect(genConfig.thinkingConfig.thinkingBudget).toBeUndefined();
    expect(genConfig.thinkingConfig.thinkingLevel).toBe("MEDIUM");
  });
});
