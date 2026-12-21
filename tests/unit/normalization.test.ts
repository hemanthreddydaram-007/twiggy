import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import {
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
} from "@/lib/normalize";

describe("normalizeDiet", () => {
  it("maps canonical values and aliases", () => {
    expect(normalizeDiet("veg")).toBe("veg");
    expect(normalizeDiet("  Vegetarian ")).toBe("veg");
    expect(normalizeDiet("JAIN")).toBe("jain");
    expect(normalizeDiet("eggetarian")).toBe("eggetarian");
    expect(normalizeDiet("egg")).toBe("eggetarian");
    expect(normalizeDiet("nonveg")).toBe("nonveg");
    expect(normalizeDiet("non-veg")).toBe("nonveg");
    expect(normalizeDiet("non veg")).toBe("nonveg");
    expect(normalizeDiet("NON_VEG")).toBe("nonveg");
  });

  it("throws AppError VALIDATION_ERROR on unknown diet", () => {
    expect(() => normalizeDiet("keto")).toThrowError(AppError);
    try {
      normalizeDiet("keto");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("VALIDATION_ERROR");
      expect((err as AppError).httpStatus).toBe(400);
    }
  });
});

describe("normalizeAllergens", () => {
  it("handles null, undefined, empty, and blank inputs", () => {
    expect(normalizeAllergens(null)).toEqual([]);
    expect(normalizeAllergens(undefined)).toEqual([]);
    expect(normalizeAllergens([])).toEqual([]);
    expect(normalizeAllergens(["  ", ""])).toEqual([]);
  });

  it("maps aliases, deduplicates, and preserves unknown lowercase tokens", () => {
    expect(
      normalizeAllergens([
        "Peanuts",
        "peanut",
        "nuts",
        "Tree Nuts",
        "tree_nuts",
        "treenut",
        "treenuts",
        "eggs",
        "Milk",
        "lactose",
        "cheese",
        "Wheat",
        "prawn",
        "prawns",
        "shrimp",
        "crab",
        "soya",
        "soybean",
        "soybeans",
        "Sesame",
      ]),
    ).toEqual([
      "peanut",
      "tree_nut",
      "egg",
      "dairy",
      "gluten",
      "shellfish",
      "soy",
      "sesame",
    ]);
  });
});

describe("normalizeCity", () => {
  it("defaults null, undefined, and empty input to Bengaluru", () => {
    expect(normalizeCity(null)).toBe("Bengaluru");
    expect(normalizeCity(undefined)).toBe("Bengaluru");
    expect(normalizeCity("   ")).toBe("Bengaluru");
  });

  it("maps aliases and case-insensitive canonical names", () => {
    expect(normalizeCity("bangalore")).toBe("Bengaluru");
    expect(normalizeCity("BLR")).toBe("Bengaluru");
    expect(normalizeCity("bombay")).toBe("Mumbai");
    expect(normalizeCity("New Delhi")).toBe("Delhi");
    expect(normalizeCity("ncr")).toBe("Delhi");
    expect(normalizeCity("madras")).toBe("Chennai");
    expect(normalizeCity("Poona")).toBe("Pune");
    expect(normalizeCity("hyderabad")).toBe("Hyderabad");
  });

  it("throws AppError VALIDATION_ERROR on unknown city", () => {
    try {
      normalizeCity("Jaipur");
      expect.unreachable("Expected normalizeCity to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("VALIDATION_ERROR");
      expect((err as AppError).httpStatus).toBe(400);
    }
  });
});
