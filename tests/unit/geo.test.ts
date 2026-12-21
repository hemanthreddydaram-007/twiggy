import { describe, expect, it } from "vitest";
import { CITY_CENTROIDS } from "@/lib/constants";
import {
  estimateDeliveryEta,
  estimateTravelMinutes,
  haversineKm,
} from "@/lib/geo";

describe("haversineKm", () => {
  it("returns 0 for identical coordinates", () => {
    const blr = CITY_CENTROIDS.Bengaluru;
    expect(haversineKm(blr.lat, blr.lng, blr.lat, blr.lng)).toBe(0);
  });

  it("computes symmetric rounded distance between cities", () => {
    const blr = CITY_CENTROIDS.Bengaluru;
    const bom = CITY_CENTROIDS.Mumbai;
    const d1 = haversineKm(blr.lat, blr.lng, bom.lat, bom.lng);
    const d2 = haversineKm(bom.lat, bom.lng, blr.lat, blr.lng);
    expect(d1).toBe(d2);
    expect(d1).toBeGreaterThan(835);
    expect(d1).toBeLessThan(855);
    expect(Number(d1.toFixed(2))).toBe(d1);
  });
});

describe("estimateTravelMinutes", () => {
  it("enforces minimum travel minutes", () => {
    expect(estimateTravelMinutes(0)).toBe(4);
    expect(estimateTravelMinutes(1.5)).toBe(4);
    expect(estimateTravelMinutes(2)).toBe(4);
    expect(estimateTravelMinutes(-3)).toBe(4);
  });

  it("rounds up distance * 2 minutes per km", () => {
    expect(estimateTravelMinutes(2.1)).toBe(5);
    expect(estimateTravelMinutes(5)).toBe(10);
  });
});

describe("estimateDeliveryEta", () => {
  it("adds prep time and estimated travel time", () => {
    expect(estimateDeliveryEta(20, 0.5)).toBe(24);
    expect(estimateDeliveryEta(15, 3.2)).toBe(22);
  });
});
