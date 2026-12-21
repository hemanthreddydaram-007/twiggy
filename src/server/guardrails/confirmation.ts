import crypto from "node:crypto";

export interface CartHashItem {
  dishId: string;
  quantity: number;
  unitPrice: number;
}

export function computeCartHash(
  restaurantId: string,
  items: CartHashItem[],
): string {
  const canonicalItems = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }));

  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ restaurantId, items: canonicalItems }))
    .digest("hex");
}

export function generateConfirmationId(): string {
  return `conf_${crypto.randomBytes(16).toString("hex")}`;
}

export function generateReconfirmCode(): string {
  return `hv_${crypto.randomBytes(12).toString("hex")}`;
}

export function verifyReconfirmCode(
  expected: string,
  provided: string,
): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
