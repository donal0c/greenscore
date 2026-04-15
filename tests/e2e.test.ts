import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EpaStation, OverpassPoi } from "../src/types.js";

vi.mock("../src/geocoding.js", () => ({
  geocodeAddress: vi.fn(),
  GeocodingError: class GeocodingError extends Error {},
}));

vi.mock("../src/fetchers/overpass.js", async () => {
  const actual = await vi.importActual<typeof import("../src/fetchers/overpass.js")>(
    "../src/fetchers/overpass.js",
  );
  return {
    ...actual,
    fetchWalkability: vi.fn(),
  };
});

vi.mock("../src/fetchers/cfram.js", () => ({
  fetchFloodZones: vi.fn(),
}));

vi.mock("../src/data/gtfsIndex.js", () => ({
  findStopsNearby: vi.fn(),
}));

vi.mock("../src/data/sapsIndex.js", () => ({
  findSapsForPoint: vi.fn(),
}));

vi.mock("../src/data/pobalIndex.js", () => ({
  findPobalForPoint: vi.fn(),
}));

vi.mock("../src/fetchers/epa.js", () => ({
  getLoadedEpaStations: vi.fn(),
  findNearestStation: vi.fn(),
}));

const geocoding = await import("../src/geocoding.js");
const overpass = await import("../src/fetchers/overpass.js");
const cfram = await import("../src/fetchers/cfram.js");
const gtfsIndex = await import("../src/data/gtfsIndex.js");
const sapsIndex = await import("../src/data/sapsIndex.js");
const pobalIndex = await import("../src/data/pobalIndex.js");
const epa = await import("../src/fetchers/epa.js");
const { computeGreenScore, WEIGHTS } = await import("../src/scoring/index.js");

describe("computeGreenScore", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(geocoding.geocodeAddress).mockResolvedValue({
      coordinates: { lat: 53.3018, lng: -6.1788 },
      routingKey: "A94",
      resolvedAddress: "Blackrock, Dublin, Ireland",
      source: "nominatim",
    });
    vi.mocked(epa.getLoadedEpaStations).mockReturnValue([
      {
        stationId: "EPA-34",
        name: "Dun Laoghaire",
        lat: 53.29,
        lng: -6.13,
        stationType: "Suburban",
      } satisfies EpaStation,
    ]);
    vi.mocked(epa.findNearestStation).mockReturnValue({
      stationId: "EPA-34",
      name: "Dun Laoghaire",
      lat: 53.29,
      lng: -6.13,
      stationType: "Suburban",
      distanceKm: 3.8,
    });
  });

  it("returns the all-fallback total of 52 when every factor degrades", async () => {
    vi.mocked(overpass.fetchWalkability).mockResolvedValue({
      pois: [],
      error: "all overpass endpoints failed",
      fromCache: false,
    });
    vi.mocked(gtfsIndex.findStopsNearby).mockImplementation(() => {
      throw new Error("GTFS unavailable");
    });
    vi.mocked(sapsIndex.findSapsForPoint).mockImplementation(() => {
      throw new Error("SAPS unavailable");
    });
    vi.mocked(cfram.fetchFloodZones).mockResolvedValue({
      fluvialCount: -1,
      coastalCount: -1,
    });
    vi.mocked(epa.findNearestStation).mockImplementation(() => {
      throw new Error("EPA unavailable");
    });
    vi.mocked(pobalIndex.findPobalForPoint).mockImplementation(() => {
      throw new Error("Pobal unavailable");
    });

    const result = await computeGreenScore("A94 VP03");

    expect(result.total).toBe(52);
    expect(result.grade).toBe("D");
    expect(result.degraded).toBe(true);
    expect(result.degradationReasons).toHaveLength(6);
  });

  it("degrades only transport when the GTFS index throws", async () => {
    vi.mocked(overpass.fetchWalkability).mockResolvedValue({
      pois: walkabilityPois(5),
      error: null,
      fromCache: false,
    });
    vi.mocked(gtfsIndex.findStopsNearby).mockImplementation(() => {
      throw new Error("GTFS unavailable");
    });
    vi.mocked(sapsIndex.findSapsForPoint).mockReturnValue({
      smallAreaId: "sa",
      pre1919: 10,
      y1919to1945: 10,
      y1946to1960: 5,
      y1961to1970: 0,
      y1971to1980: 0,
      y1981to1990: 0,
      y1991to2000: 40,
      y2001to2010: 20,
      y2011to2015: 10,
      y2016plus: 5,
      notStated: 0,
      total: 100,
    });
    vi.mocked(cfram.fetchFloodZones).mockResolvedValue({
      fluvialCount: 0,
      coastalCount: 0,
    });
    vi.mocked(pobalIndex.findPobalForPoint).mockReturnValue({
      edId: "ed",
      edName: "Blackrock",
      deprivationScore: 20.4,
      category: 9,
      label: "Very Affluent",
    });

    const result = await computeGreenScore("A94 VP03");

    expect(result.degraded).toBe(true);
    expect(result.degradationReasons).toEqual(["Transport data unavailable"]);
  });

  it("keeps arithmetic aligned with weighted factors", async () => {
    vi.mocked(overpass.fetchWalkability).mockResolvedValue({
      pois: walkabilityPois(5),
      error: null,
      fromCache: false,
    });
    vi.mocked(gtfsIndex.findStopsNearby).mockReturnValue([
      {
        stopId: "1",
        stopName: "Blackrock DART",
        lat: 53.3,
        lng: -6.17,
        routeIds: ["DART", "7", "7A", "46A", "145", "155"],
        routeTypes: [2, 3],
      },
    ]);
    vi.mocked(sapsIndex.findSapsForPoint).mockReturnValue({
      smallAreaId: "fixture",
      pre1919: 10,
      y1919to1945: 10,
      y1946to1960: 5,
      y1961to1970: 0,
      y1971to1980: 0,
      y1981to1990: 0,
      y1991to2000: 40,
      y2001to2010: 20,
      y2011to2015: 10,
      y2016plus: 5,
      notStated: 0,
      total: 100,
    });
    vi.mocked(cfram.fetchFloodZones).mockResolvedValue({
      fluvialCount: 75,
      coastalCount: 0,
    });
    vi.mocked(pobalIndex.findPobalForPoint).mockReturnValue({
      edId: "ed",
      edName: "Blackrock",
      deprivationScore: 20.4,
      category: 9,
      label: "Very Affluent",
    });

    const result = await computeGreenScore("A94 VP03");
    const expected = Math.round(
      result.factors.walkability.score * WEIGHTS.walkability +
        result.factors.transport.score * WEIGHTS.transport +
        result.factors.housing.score * WEIGHTS.housing +
        result.factors.flood.score * WEIGHTS.flood +
        result.factors.air.score * WEIGHTS.air +
        result.factors.deprivation.score * WEIGHTS.deprivation,
    );

    expect(result.total).toBe(expected);
    expect(result.degraded).toBe(false);
    expect(result.degradationReasons).toEqual([]);
  });
});

describe("fetchWalkability cache", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("serves the second request from memory", async () => {
    const actualOverpass = await vi.importActual<typeof import("../src/fetchers/overpass.js")>(
      "../src/fetchers/overpass.js",
    );
    actualOverpass.resetWalkabilityCache();

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            elements: [poi({ amenity: "cafe" })],
          }),
          { status: 200 },
        ),
      );

    const first = await actualOverpass.fetchWalkability(53.3, -6.17, "A94");
    const second = await actualOverpass.fetchWalkability(53.3, -6.17, "A94");

    expect(first.fromCache).toBe(false);
    expect(second.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

function walkabilityPois(categoryCount: number): OverpassPoi[] {
  const candidates = [
    poi({ shop: "supermarket" }),
    poi({ amenity: "pharmacy" }),
    poi({ amenity: "doctors" }),
    poi({ amenity: "school" }),
    poi({ leisure: "park" }),
    poi({ amenity: "cafe" }),
    poi({ amenity: "restaurant" }),
  ];
  return candidates.slice(0, categoryCount);
}

function poi(tags: OverpassPoi["tags"]): OverpassPoi {
  return {
    id: 1,
    lat: 53.3,
    lon: -6.17,
    tags,
  };
}
