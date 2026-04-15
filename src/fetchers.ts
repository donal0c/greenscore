import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { distanceMetres } from "./coordinates.js";
import {
  callGeminiMaps,
  callGeminiSearch,
  parseBerResponse,
  parseTransportResponse,
  parseWalkabilityResponse,
} from "./gemini.js";
import type {
  AirQualityData,
  BerData,
  FetcherResult,
  FloodResult,
  GeoPoint,
  TransportData,
  WalkabilityData,
} from "./types.js";

const FIXTURES_DIR = fileURLToPath(new URL("../fixtures/", import.meta.url));
const DEFAULT_HEADERS = {
  "User-Agent": "GreenScore/2.0 (contact@alludium.ai)",
};

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  class?: string;
  importance?: number;
  address?: {
    county?: string;
  };
}

interface AirStationFeature {
  properties?: {
    Station_Name?: string;
    Station_Code?: string;
    Area_Classification?: string;
    Station_Classification?: string;
    Parameter_1?: string;
    Easting?: number;
    Northing?: number;
  };
  geometry?: {
    coordinates?: [number, number];
  };
}

let airStationsCache: AirStationFeature[] | null = null;

function isMockMode(): boolean {
  return process.env.MOCK_MODE === "true";
}

async function readFixture<T>(filename: string): Promise<T> {
  const contents = await readFile(new URL(filename, `file://${FIXTURES_DIR}`), "utf8");
  return JSON.parse(contents) as T;
}

function successResult<T>(data: T): FetcherResult<T> {
  return { data, error: null, mock: isMockMode() };
}

function errorResult<T>(error: string): FetcherResult<T> {
  return { data: null, error, mock: isMockMode() };
}

function selectNominatimFixture(address: string): string {
  const normalized = address.trim().toLowerCase();
  if (normalized === "blackrock dublin") {
    return "nominatim_blackrock.json";
  }
  if (normalized === "a94 vp03") {
    return "nominatim_eircode.json";
  }
  if (normalized === "ballinasloe galway") {
    return "nominatim_ballinasloe.json";
  }
  return "nominatim_invalid.json";
}

function pickBestGeoResult(results: NominatimResult[]): NominatimResult | null {
  if (results.length === 0) {
    return null;
  }

  const placeResults = results.filter((result) => result.class === "place");
  const candidates = placeResults.length > 0 ? placeResults : results;

  return candidates.sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))[0] ?? null;
}

export async function geocodeAddress(address: string): Promise<FetcherResult<GeoPoint>> {
  try {
    let results: NominatimResult[];

    if (isMockMode()) {
      results = await readFixture<NominatimResult[]>(selectNominatimFixture(address));
    } else {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("q", address);
      url.searchParams.set("format", "json");
      url.searchParams.set("limit", "3");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("countrycodes", "ie");

      const response = await fetch(url, { headers: DEFAULT_HEADERS });
      if (!response.ok) {
        return errorResult(`geocoding failed: HTTP ${response.status}`);
      }
      results = (await response.json()) as NominatimResult[];
    }

    const best = pickBestGeoResult(results);
    if (!best) {
      return errorResult("address not found");
    }

    return {
      data: {
        lat: Number.parseFloat(best.lat),
        lon: Number.parseFloat(best.lon),
        displayName: best.display_name,
        county: best.address?.county ?? "County Dublin",
      },
      error: null,
      mock: isMockMode(),
    };
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : "geocoding failed");
  }
}

export async function fetchFloodRisk(
  easting: number,
  northing: number,
): Promise<FetcherResult<FloodResult>> {
  try {
    let fluvialFeatures = 0;
    let coastalFeatures = 0;

    if (isMockMode()) {
      const fluvialFixture = easting > 310000
        ? "cfram_fluvial_blackrock.json"
        : "cfram_flood_rural_empty.json";
      const coastalFixture = easting > 310000
        ? "cfram_coastal_blackrock.json"
        : "cfram_coastal_rural_empty.json";

      const [fluvial, coastal] = await Promise.all([
        readFixture<{ totalFeatures: number }>(fluvialFixture),
        readFixture<{ totalFeatures: number }>(coastalFixture),
      ]);

      fluvialFeatures = fluvial.totalFeatures;
      coastalFeatures = coastal.totalFeatures;
    } else {
      const bbox = `${easting - 500},${northing - 500},${easting + 500},${northing + 500}`;
      const buildUrl = (typeNames: string) => {
        const url = new URL("https://www.floodinfo.ie/geoserver/wfs");
        url.searchParams.set("service", "WFS");
        url.searchParams.set("version", "2.0.0");
        url.searchParams.set("request", "GetFeature");
        url.searchParams.set("typeNames", typeNames);
        url.searchParams.set("outputFormat", "application/json");
        url.searchParams.set("count", "100");
        url.searchParams.set("CQL_FILTER", `BBOX(geom,${bbox})`);
        return url;
      };

      const [fluvialResponse, coastalResponse] = await Promise.all([
        fetch(buildUrl("national_cfram_datasets:ex_w_h_100")),
        fetch(buildUrl("national_cfram_datasets:ex_w_c_100")),
      ]);

      if (!fluvialResponse.ok || !coastalResponse.ok) {
        return errorResult("flood risk request failed");
      }

      fluvialFeatures = Number((await fluvialResponse.json()).totalFeatures ?? 0);
      coastalFeatures = Number((await coastalResponse.json()).totalFeatures ?? 0);
    }

    return {
      data: {
        inFloodZone: fluvialFeatures > 0 || coastalFeatures > 0,
        fluvialFeatures,
        coastalFeatures,
      },
      error: null,
      mock: isMockMode(),
    };
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : "flood risk failed");
  }
}

export async function fetchWalkability(address: string): Promise<FetcherResult<WalkabilityData>> {
  try {
    const text = isMockMode()
      ? await readFile(
          new URL(
            /prose/i.test(address)
              ? "gemini_walkability_prose.json"
              : "gemini_walkability_blackrock.json",
            `file://${FIXTURES_DIR}`,
          ),
          "utf8",
        )
      : await callGeminiMaps(
          `For the address "${address}" in Ireland, list all walkable amenities within 1km.
Include supermarkets, schools, parks, pharmacies, cafes/restaurants, healthcare, gyms.
For each category give count and names.
Return ONLY valid JSON (no markdown fences, no prose):
{"supermarkets":[],"schools":[],"parks":[],"pharmacies":[],"cafes_restaurants":[],"healthcare":[],"gyms":[]}`,
        );

    return successResult(parseWalkabilityResponse(text));
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : "walkability failed");
  }
}

export async function fetchTransport(address: string): Promise<FetcherResult<TransportData>> {
  try {
    const text = isMockMode()
      ? await readFile(
          new URL(
            /prose/i.test(address)
              ? "gemini_transport_prose.json"
              : "gemini_transport_blackrock.json",
            `file://${FIXTURES_DIR}`,
          ),
          "utf8",
        )
      : await callGeminiMaps(
          `For the address "${address}" in Ireland, what public transport options exist within 500m?
List bus routes with route numbers, train/DART stations, Luas stops.
Return ONLY valid JSON (no markdown fences, no prose):
{"bus_routes":[{"route":"","stops":[]}],"train_stations":[{"name":"","type":"","lines":[]}],"luas_stops":[]}`,
        );

    return successResult(parseTransportResponse(text));
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : "transport failed");
  }
}

export async function fetchBer(county: string): Promise<FetcherResult<BerData>> {
  try {
    const text = isMockMode()
      ? await readFile(
          new URL(
            /fallback/i.test(county) ? "gemini_ber_fallback.json" : "gemini_ber_blackrock.json",
            `file://${FIXTURES_DIR}`,
          ),
          "utf8",
        )
      : await callGeminiSearch(
          `What percentage of homes in ${county}, Ireland are rated A or B on the BER scale?
Use the most recent SEAI or CSO data available.
Return ONLY valid JSON (no markdown fences, no prose):
{"area":"","avg_ber_rating":"","pct_a_b_rated":0,"data_notes":""}`,
        );

    return {
      data: parseBerResponse(text, county),
      error: null,
      mock: isMockMode(),
    };
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : "BER failed");
  }
}

async function loadAirStations(): Promise<AirStationFeature[]> {
  if (airStationsCache) {
    return airStationsCache;
  }

  if (isMockMode()) {
    const fixture = await readFixture<{ features: AirStationFeature[] }>("epa_stations.json");
    airStationsCache = fixture.features;
    return airStationsCache;
  }

  const url = new URL("https://gis.epa.ie/geoserver/EPA/ows");
  url.searchParams.set("service", "WFS");
  url.searchParams.set("version", "2.0.0");
  url.searchParams.set("request", "GetFeature");
  url.searchParams.set("typeNames", "EPA:AIR_MonitoringSites");
  url.searchParams.set("outputFormat", "application/json");
  url.searchParams.set("count", "200");
  url.searchParams.set("CQL_FILTER", "Monitoring_Type='Current Monitoring Site'");

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`EPA request failed: HTTP ${response.status}`);
  }

  const payload = (await response.json()) as { features?: AirStationFeature[] };
  airStationsCache = payload.features ?? [];
  return airStationsCache;
}

export function __resetAirQualityCache(): void {
  airStationsCache = null;
}

export async function fetchAirQuality(
  easting: number,
  northing: number,
): Promise<FetcherResult<AirQualityData>> {
  try {
    const stations = await loadAirStations();
    const nearest = stations
      .map((feature) => {
        const e = feature.properties?.Easting ?? feature.geometry?.coordinates?.[0] ?? 0;
        const n = feature.properties?.Northing ?? feature.geometry?.coordinates?.[1] ?? 0;
        const distanceKm = distanceMetres({ easting, northing }, { easting: e, northing: n }) / 1000;
        return { feature, distanceKm };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)[0];

    if (!nearest) {
      return errorResult("no EPA stations available");
    }

    return {
      data: {
        nearestStation: nearest.feature.properties?.Station_Name ?? "Unknown",
        stationCode: nearest.feature.properties?.Station_Code ?? "Unknown",
        distanceKm: Number(nearest.distanceKm.toFixed(1)),
        areaClassification: nearest.feature.properties?.Area_Classification ?? "Unknown",
        stationClassification: nearest.feature.properties?.Station_Classification ?? "Unknown",
        parameter: nearest.feature.properties?.Parameter_1,
      },
      error: null,
      mock: isMockMode(),
    };
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : "air quality failed");
  }
}
