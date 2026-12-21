import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, users } from "@/db/schema";
import { CITY_CENTROIDS, DEFAULT_BUDGET_INR } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import {
  evalTokenSchema,
  loginSchema,
  profileUpdateSchema,
  signupSchema,
} from "@/lib/validation";
import {
  generateBearerToken,
  hashPassword,
  verifyPassword,
} from "@/server/auth/crypto";
import { AUTH_USER_SELECT, type AuthUser } from "@/server/auth/session";

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const pgErr = err as { code?: string; cause?: { code?: string } };
  return pgErr.code === "23505" || pgErr.cause?.code === "23505";
}

export async function signup(
  input: unknown,
): Promise<{ user: AuthUser; mcp_token: string }> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", 400, "Invalid signup payload.", {
      issues: parsed.error.issues,
    });
  }

  const data = parsed.data;
  const centroid = CITY_CENTROIDS[data.city];
  const passwordHash = hashPassword(data.password);
  const { plaintext, hash } = generateBearerToken();

  try {
    const user = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          email: data.email,
          passwordHash,
          name: data.name,
          city: data.city,
          address: data.address ?? centroid.defaultAddress,
          lat: centroid.lat,
          lng: centroid.lng,
          diet: data.diet,
          allergens: data.allergens,
          defaultBudget: data.defaultBudget,
          isEvalUser: false,
        })
        .returning(AUTH_USER_SELECT);

      await tx.insert(apiTokens).values({
        userId: created.id,
        tokenHash: hash,
        label: "default",
      });

      return created;
    });

    return { user, mcp_token: plaintext };
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError("VALIDATION_ERROR", 409, "Email already registered");
    }
    throw err;
  }
}

export async function login(input: unknown): Promise<AuthUser> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", 400, "Invalid login payload.", {
      issues: parsed.error.issues,
    });
  }

  const [row] = await db
    .select({
      ...AUTH_USER_SELECT,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);

  if (!row || !verifyPassword(parsed.data.password, row.passwordHash)) {
    throw new AppError("UNAUTHORIZED", 401, "Invalid email or password.");
  }

  const { passwordHash: _passwordHash, ...user } = row;
  void _passwordHash;
  return user;
}

export async function updateProfile(
  userId: string,
  input: unknown,
): Promise<AuthUser> {
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "VALIDATION_ERROR",
      400,
      "Invalid profile update payload.",
      { issues: parsed.error.issues },
    );
  }

  const data = parsed.data;
  const patch: Partial<typeof users.$inferInsert> = {};

  if (data.name !== undefined) patch.name = data.name;
  if (data.address !== undefined) patch.address = data.address;
  if (data.diet !== undefined) patch.diet = data.diet;
  if (data.allergens !== undefined) patch.allergens = data.allergens;
  if (data.defaultBudget !== undefined) patch.defaultBudget = data.defaultBudget;

  if (data.city !== undefined) {
    patch.city = data.city;
    if (data.lat === undefined && data.lng === undefined) {
      const centroid = CITY_CENTROIDS[data.city];
      patch.lat = centroid.lat;
      patch.lng = centroid.lng;
    }
  }
  if (data.lat !== undefined) patch.lat = data.lat;
  if (data.lng !== undefined) patch.lng = data.lng;

  if (Object.keys(patch).length === 0) {
    const [existing] = await db
      .select(AUTH_USER_SELECT)
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!existing) {
      throw new AppError("NOT_FOUND", 404, "User not found.");
    }
    return existing;
  }

  const [updated] = await db
    .update(users)
    .set(patch)
    .where(eq(users.id, userId))
    .returning(AUTH_USER_SELECT);

  if (!updated) {
    throw new AppError("NOT_FOUND", 404, "User not found.");
  }

  return updated;
}

export async function rotateBearerToken(
  userId: string,
  label = "default",
): Promise<{ token: string; label: string }> {
  const cleanLabel = label.trim() || "default";
  const { plaintext, hash } = generateBearerToken();

  await db.transaction(async (tx) => {
    await tx
      .update(apiTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)));

    await tx.insert(apiTokens).values({
      userId,
      tokenHash: hash,
      label: cleanLabel,
    });
  });

  return { token: plaintext, label: cleanLabel };
}

export async function createEvalUserAndToken(rawPayload: unknown): Promise<{
  token: string;
  user_id: string;
  profile: {
    city: string;
    address: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  };
}> {
  const parsed = evalTokenSchema.safeParse(rawPayload ?? {});
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", 400, "Invalid eval token payload.", {
      issues: parsed.error.issues,
    });
  }

  const data = parsed.data;
  const city = data.city ?? "Bengaluru";
  const diet = data.diet ?? "veg";
  const allergens = data.allergens ?? [];
  const defaultBudget = data.budget ?? data.defaultBudget ?? DEFAULT_BUDGET_INR;
  const centroid = CITY_CENTROIDS[city];
  const email = data.email ?? `eval-${crypto.randomUUID()}@twiggy.eval`;
  const passwordHash = hashPassword(crypto.randomBytes(24).toString("hex"));
  const { plaintext, hash } = generateBearerToken();

  const user = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        email,
        passwordHash,
        name: data.name ?? `Eval User (${diet})`,
        city,
        address: centroid.defaultAddress,
        lat: centroid.lat,
        lng: centroid.lng,
        diet,
        allergens,
        defaultBudget,
        isEvalUser: true,
      })
      .returning(AUTH_USER_SELECT);

    await tx.insert(apiTokens).values({
      userId: created.id,
      tokenHash: hash,
      label: data.label,
    });

    return created;
  });

  return {
    token: plaintext,
    user_id: user.id,
    profile: {
      city: user.city,
      address: user.address,
      diet: user.diet,
      allergens: user.allergens,
      default_budget: user.defaultBudget,
    },
  };
}
