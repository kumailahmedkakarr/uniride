import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_RIDE_DISTANCE_KM,
  PASSENGER_DISTANCE_LIMIT_ERROR,
  QUETTA_CENTER,
  RIDER_DISTANCE_LIMIT_ERROR,
  distanceLimitMessage,
  enforceMinimumPhysicalDistance,
  estimateLiveArrival,
  evaluateDistanceLimit,
  isWithinQuettaArea,
} from "@/lib/maps/quetta";
import { signRouteVerification, verifyRouteSignature } from "@/lib/maps/distance-guard";

describe("Quetta 30 KM ride limit & live GPS calculations", () => {
  it("centers service area in Quetta, Balochistan and rejects distant cities", () => {
    expect(isWithinQuettaArea(QUETTA_CENTER)).toBe(true);
    // Sariab Road to BUITEMS Takatu Campus inside Quetta
    expect(isWithinQuettaArea({ lat: 30.1408, lng: 66.9896 })).toBe(true);
    expect(isWithinQuettaArea({ lat: 30.2683, lng: 67.0033 })).toBe(true);
    // Lahore is far outside Quetta
    expect(isWithinQuettaArea({ lat: 31.5204, lng: 74.3587 })).toBe(false);
  });

  it("allows 5 KM, 15 KM, 29 KM, and exact 30.0 KM rides for riders and passengers", () => {
    for (const km of [5, 12, 15, 20, 29, 30]) {
      const r = evaluateDistanceLimit(km, "provider", DEFAULT_MAX_RIDE_DISTANCE_KM);
      const p = evaluateDistanceLimit(km, "passenger", DEFAULT_MAX_RIDE_DISTANCE_KM);
      expect(r.allowed).toBe(true);
      expect(r.message).toBeNull();
      expect(p.allowed).toBe(true);
      expect(p.message).toBeNull();
    }
  });

  it("rejects 30.1 KM, 35 KM, and 50 KM rides with the exact required error messages", () => {
    for (const km of [30.1, 31, 35, 50]) {
      const riderOutcome = evaluateDistanceLimit(km, "provider");
      expect(riderOutcome.allowed).toBe(false);
      expect(riderOutcome.message).toBe(RIDER_DISTANCE_LIMIT_ERROR);

      const paxOutcome = evaluateDistanceLimit(km, "passenger");
      expect(paxOutcome.allowed).toBe(false);
      expect(paxOutcome.message).toBe(PASSENGER_DISTANCE_LIMIT_ERROR);
    }
    expect(distanceLimitMessage("provider", 30)).toBe(RIDER_DISTANCE_LIMIT_ERROR);
    expect(distanceLimitMessage("passenger", 30)).toBe(PASSENGER_DISTANCE_LIMIT_ERROR);
  });

  it("prevents client-manipulated distance deflation below physical straight-line distance", () => {
    // Quetta Center -> Mastung (> 43 km straight-line)
    const quetta = { lat: 30.1798, lng: 66.975 };
    const mastung = { lat: 29.7997, lng: 66.8455 };
    const enforced = enforceMinimumPhysicalDistance([quetta, mastung], 8);
    expect(enforced).toBeGreaterThan(30);
    expect(evaluateDistanceLimit(enforced, "provider").allowed).toBe(false);
    expect(evaluateDistanceLimit(enforced, "passenger").allowed).toBe(false);
  });

  it("validates HMAC-signed route tokens and rejects tampered distances or expired signatures", () => {
    const issuedAt = Date.now();
    const payload = {
      distanceKm: 18.4,
      maxDistanceKm: 30,
      originLat: 30.1408,
      originLng: 66.9896,
      destLat: 30.2683,
      destLng: 67.0033,
      issuedAt,
    };
    const sig = signRouteVerification(payload);
    expect(verifyRouteSignature(payload, sig)).toBe(true);
    // Tampering distance
    expect(verifyRouteSignature({ ...payload, distanceKm: 10 }, sig)).toBe(false);
    // Expired timestamp
    expect(verifyRouteSignature({ ...payload, issuedAt: issuedAt - 20 * 60_000 }, sig)).toBe(false);
  });

  it("calculates live remaining distance and ETA cleanly from GPS fixes", () => {
    const current = { lat: 30.1798, lng: 66.975 };
    const dest = { lat: 30.2683, lng: 67.0033 };
    const moving = estimateLiveArrival(current, dest, 10); // 10 m/s = 36 km/h
    expect(moving.remainingKm).toBeGreaterThan(9);
    expect(moving.remainingKm).toBeLessThan(20);
    expect(moving.etaMinutes).toBeGreaterThanOrEqual(1);

    const arrived = estimateLiveArrival(dest, dest, 0);
    expect(arrived.remainingKm).toBe(0);
    expect(arrived.etaMinutes).toBe(1);
  });
});
