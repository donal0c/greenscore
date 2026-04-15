import { describe, expect, it, beforeEach } from "vitest";

import {
  __resetAirQualityCache,
  fetchAirQuality,
  fetchBer,
  fetchFloodRisk,
  fetchTransport,
  fetchWalkability,
  geocodeAddress,
} from "../src/fetchers.js";
import { callWithRetryAndTimeout, extractJSON } from "../src/gemini.js";

describe("fetchers", () => {
  beforeEach(() => {
    process.env.MOCK_MODE = "true";
    __resetAirQualityCache();
  });

  it("geocodes a valid Irish address", async () => {
    const result = await geocodeAddress("Blackrock Dublin");
    expect(result.error).toBeNull();
    expect(result.data?.lat).toBeGreaterThan(53.29);
    expect(result.data?.lat).toBeLessThan(53.31);
    expect(result.data?.county).toBe("County Dublin");
  });

  it("geocodes an Eircode", async () => {
    const result = await geocodeAddress("A94 VP03");
    expect(result.error).toBeNull();
    expect(result.data?.displayName).toContain("A94 VP03");
  });

  it("returns address not found for invalid addresses", async () => {
    const result = await geocodeAddress("xyz123invalid");
    expect(result.data).toBeNull();
    expect(result.error).toBe("address not found");
  });

  it("prefers place results over railway results", async () => {
    const result = await geocodeAddress("Ballinasloe Galway");
    expect(result.error).toBeNull();
    expect(result.data?.displayName).toContain("Ballinasloe");
    expect(result.data?.displayName).not.toContain("Railway Station");
  });

  it("loads Blackrock flood fixtures correctly", async () => {
    const result = await fetchFloodRisk(321000, 231000);
    expect(result.data).toEqual({
      inFloodZone: true,
      fluvialFeatures: 75,
      coastalFeatures: 0,
    });
  });

  it("treats zero-feature flood responses as no flood zone", async () => {
    const result = await fetchFloodRisk(297000, 140000);
    expect(result.data).toEqual({
      inFloodZone: false,
      fluvialFeatures: 0,
      coastalFeatures: 0,
    });
  });

  it("returns all walkability categories from mock JSON", async () => {
    const result = await fetchWalkability("Blackrock Dublin");
    expect(result.data?.supermarkets.length).toBeGreaterThan(0);
    expect(result.data?.schools.length).toBeGreaterThan(0);
    expect(result.data?.parks.length).toBeGreaterThan(0);
    expect(result.data?.pharmacies.length).toBeGreaterThan(0);
    expect(result.data?.cafes_restaurants.length).toBeGreaterThan(0);
    expect(result.data?.healthcare.length).toBeGreaterThan(0);
    expect(result.data?.gyms.length).toBeGreaterThan(0);
  });

  it("handles prose walkability responses", async () => {
    const result = await fetchWalkability("walkability prose");
    expect(result.data?.supermarkets).toHaveLength(1);
    expect(result.data?.parks).toHaveLength(1);
  });

  it("returns DART stations from mock transport JSON", async () => {
    const result = await fetchTransport("Blackrock Dublin");
    expect(result.data?.train_stations.some((station) => /DART/i.test(station.type))).toBe(true);
  });

  it("handles prose transport responses", async () => {
    const result = await fetchTransport("transport prose");
    expect(result.data?.train_stations.length).toBeGreaterThan(0);
    expect(result.data?.bus_routes.length).toBeGreaterThan(0);
  });

  it("returns numeric BER data", async () => {
    const result = await fetchBer("County Dublin");
    expect(result.data?.pct_a_b_rated).toBe(32);
  });

  it("falls back to 31 when BER prose has no percentage", async () => {
    const result = await fetchBer("fallback county");
    expect(result.data?.pct_a_b_rated).toBe(31);
  });

  it("finds the nearest EPA station for Blackrock", async () => {
    const result = await fetchAirQuality(321000, 231000);
    expect(result.data?.nearestStation).toBe("Dun Laoghaire D13");
    expect(result.data?.distanceKm).toBeGreaterThan(3);
    expect(result.data?.distanceKm).toBeLessThan(5);
    expect(result.data?.areaClassification).toBe("Suburban");
    expect(result.data?.stationClassification).toBe("Background");
  });

  it("finds a station more than 20km away for a rural coordinate", async () => {
    const result = await fetchAirQuality(170000, 90000);
    expect(result.data?.distanceKm).toBeGreaterThan(20);
  });

  it("times out without throwing", async () => {
    await expect(
      callWithRetryAndTimeout(
        () => new Promise((resolve) => setTimeout(() => resolve("late"), 30)),
        5,
        0,
      ),
    ).rejects.toThrow("timeout");
  });

  it("returns null from extractJSON for prose", () => {
    expect(extractJSON("This is prose without JSON.")).toBeNull();
  });
});
