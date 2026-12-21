import { MIN_TRAVEL_MINUTES, TRAVEL_MINUTES_PER_KM } from "./constants";

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLng / 2) ** 2;
  const clamped = Math.min(1, Math.max(0, h));
  const distance = 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));

  return Math.round(distance * 100) / 100;
}

export function estimateTravelMinutes(distanceKm: number): number {
  return Math.max(
    MIN_TRAVEL_MINUTES,
    Math.ceil(distanceKm * TRAVEL_MINUTES_PER_KM),
  );
}

export function estimateDeliveryEta(
  prepMinutes: number,
  distanceKm: number,
): number {
  return prepMinutes + estimateTravelMinutes(distanceKm);
}
