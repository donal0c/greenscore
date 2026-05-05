import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  GeocodingError,
  extractRoutingKey,
  geocodeAddress,
} from "../src/geocoding.js";

describe("extractRoutingKey", () => {
  it("extracts routing key from compact eircode", () => {
    expect(extractRoutingKey("A94VP03")).toBe("A94");
  });

  it("extracts routing key from lettered routing key", () => {
    expect(extractRoutingKey("D6W 1234")).toBe("D6W");
  });
});

describe("geocodeAddress", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("falls back to routing-key centroid when full eircode is not found", async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([]), { status: 200 }),
    );

    const result = await geocodeAddress("A94 VP03");

    expect(result.routingKey).toBe("A94");
    expect(result.source).toBe("routing-key-fallback");
    expect(result.resolvedAddress).toBe("Blackrock");
    expect(result.coordinates.lat).toBeCloseTo(53.3015, 4);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to centroid when area geocoding also fails", async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify([]), { status: 200 })),
    );

    const result = await geocodeAddress("H91 E1XY");

    expect(result.routingKey).toBe("H91");
    expect(result.source).toBe("routing-key-fallback");
    expect(result.coordinates.lat).toBeCloseTo(53.2719, 3);
    expect(result.coordinates.lng).toBeCloseTo(-9.0489, 3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses the P51 routing-key centroid when P51 Y070 is absent from Nominatim", async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([]), { status: 200 }),
    );

    const result = await geocodeAddress("P51 Y070");

    expect(result.routingKey).toBe("P51");
    expect(result.source).toBe("routing-key-fallback");
    expect(result.resolvedAddress).toBe("Mallow");
    expect(result.coordinates.lat).toBeCloseTo(52.1333, 4);
    expect(result.coordinates.lng).toBeCloseTo(-8.6333, 4);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("geocodes a plain text address", async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            lat: "53.3419",
            lon: "-6.2603",
            display_name: "Grafton Street, Dublin, Ireland",
          },
        ]),
        { status: 200 },
      ),
    );

    const result = await geocodeAddress("Grafton Street, Dublin");

    expect(result.source).toBe("nominatim");
    expect(result.routingKey).toBe("");
    expect(result.resolvedAddress).toContain("Grafton Street");
  });

  it("throws for invalid input when no geocoding result is found", async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([]), { status: 200 }),
    );

    await expect(geocodeAddress("ZZZZZZ")).rejects.toBeInstanceOf(
      GeocodingError,
    );
  });
});
