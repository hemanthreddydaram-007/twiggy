import crypto from "node:crypto";

const SCRYPT_KEY_LENGTH = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedHex = crypto
    .scryptSync(password, salt, SCRYPT_KEY_LENGTH)
    .toString("hex");
  return `${salt}:${derivedHex}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) {
    return false;
  }

  const [salt, storedHex] = parts;
  if (!salt || !storedHex || storedHex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(storedHex)) {
    return false;
  }

  const storedKey = Buffer.from(storedHex, "hex");
  const derivedKey = crypto.scryptSync(password, salt, storedKey.length);
  return crypto.timingSafeEqual(derivedKey, storedKey);
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateBearerToken(): { plaintext: string; hash: string } {
  const plaintext = `twg_${crypto.randomBytes(32).toString("hex")}`;
  return { plaintext, hash: hashToken(plaintext) };
}

export function generateSessionToken(): { plaintext: string; hash: string } {
  const plaintext = crypto.randomBytes(32).toString("hex");
  return { plaintext, hash: hashToken(plaintext) };
}
