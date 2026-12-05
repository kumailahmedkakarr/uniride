import { describe, expect, it } from "vitest";
import { fuelContribution, haversineKm } from "@/lib/fare";

describe("fuel contribution (client preview mirror of the DB engine)", () => {
  it("matches the specification example: 20 km, 40 km/L, Rs 280/L, driver + 1", () => {
    const r = fuelContribution({ distanceKm: 20, mileageKmpl: 40, petrolPrice: 280, seats: 1, commissionRate: 10 });
    expect(r).toEqual({ totalFuelCost: 140, perSeat: 70, commissionPerSeat: 7, netPerSeat: 63 });
  });
  it("splits between the driver and every offered seat (driver absorbs empty seats)", () => {
    const r = fuelContribution({ distanceKm: 24, mileageKmpl: 12, petrolPrice: 280, seats: 3, commissionRate: 10 });
    expect(r.totalFuelCost).toBe(560);
    expect(r.perSeat).toBe(140);
  });
  it("rejects invalid inputs", () => {
    expect(() => fuelContribution({ distanceKm: 0, mileageKmpl: 40, petrolPrice: 280, seats: 1, commissionRate: 10 })).toThrow();
    expect(() => fuelContribution({ distanceKm: 10, mileageKmpl: 40, petrolPrice: 280, seats: 0, commissionRate: 10 })).toThrow();
  });
  it("computes great-circle distance", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.19, 1);
    expect(haversineKm({ lat: 30.2, lng: 67 }, { lat: 30.2, lng: 67 })).toBe(0);
  });
});
