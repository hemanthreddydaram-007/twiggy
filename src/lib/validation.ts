import { z } from "zod";
import { DEFAULT_BUDGET_INR } from "./constants";
import { AppError } from "./errors";
import { normalizeAllergens, normalizeCity, normalizeDiet } from "./normalize";

const cityField = z.string().transform((value, ctx) => {
  try {
    return normalizeCity(value);
  } catch (err) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: err instanceof AppError ? err.message : "Invalid city.",
    });
    return z.NEVER;
  }
});

const dietField = z.string().transform((value, ctx) => {
  try {
    return normalizeDiet(value);
  } catch (err) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: err instanceof AppError ? err.message : "Invalid diet.",
    });
    return z.NEVER;
  }
});

const allergensField = z
  .array(z.string())
  .transform((values) => normalizeAllergens(values));

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(100),
  city: cityField.default("Bengaluru"),
  address: z
    .string({ required_error: "Delivery address is required." })
    .trim()
    .min(1, "Delivery address is required.")
    .max(300),
  diet: dietField.default("veg"),
  allergens: allergensField.default([]),
  defaultBudget: z.number().int().positive().max(100000).default(DEFAULT_BUDGET_INR),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    city: cityField.optional(),
    address: z.string().trim().min(1).max(300).optional(),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
    diet: dietField.optional(),
    allergens: allergensField.optional(),
    defaultBudget: z.number().int().positive().max(100000).optional(),
  })
  .strict();

export const evalTokenSchema = z.object({
  label: z.string().trim().min(1).max(80).default("default"),
  email: z.string().trim().toLowerCase().email().optional(),
  name: z.string().trim().min(1).max(100).optional(),
  city: cityField.optional(),
  diet: dietField.optional(),
  allergens: allergensField.optional(),
  budget: z.number().int().positive().max(100000).optional(),
  defaultBudget: z.number().int().positive().max(100000).optional(),
});
