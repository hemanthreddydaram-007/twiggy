import { describe, expect, it } from "vitest";
import {
  generateBearerToken,
  generateSessionToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/server/auth/crypto";

describe("password hashing", () => {
  it("hashes with a random salt and verifies matching passwords", () => {
    const hash1 = hashPassword("TwiggyDemo123!");
    const hash2 = hashPassword("TwiggyDemo123!");

    expect(hash1).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(hash1).not.toBe(hash2);
    expect(verifyPassword("TwiggyDemo123!", hash1)).toBe(true);
    expect(verifyPassword("WrongPassword!", hash1)).toBe(false);
  });

  it("returns false for malformed stored hashes", () => {
    expect(verifyPassword("pass", "")).toBe(false);
    expect(verifyPassword("pass", "nosalt")).toBe(false);
    expect(verifyPassword("pass", "salt:nothex")).toBe(false);
    expect(verifyPassword("pass", "salt:abc")).toBe(false);
    expect(verifyPassword("pass", "a:b:c")).toBe(false);
  });
});

describe("tokens", () => {
  it("generates twg_-prefixed bearer tokens matching SHA-256 hash", () => {
    const first = generateBearerToken();
    const second = generateBearerToken();

    expect(first.plaintext).toMatch(/^twg_[0-9a-f]{64}$/);
    expect(first.plaintext).not.toBe(second.plaintext);
    expect(first.hash).toBe(hashToken(first.plaintext));
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("generates hex session tokens matching SHA-256 hash", () => {
    const first = generateSessionToken();
    const second = generateSessionToken();

    expect(first.plaintext).toMatch(/^[0-9a-f]{64}$/);
    expect(first.plaintext).not.toBe(second.plaintext);
    expect(first.hash).toBe(hashToken(first.plaintext));
  });
});
