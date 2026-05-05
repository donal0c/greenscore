import { toIrishGrid } from "../coordinates.js";
import { getLoadedEpaStations, findNearestStation } from "../fetchers/epa.js";
import { fetchFloodZones } from "../fetchers/cfram.js";
import { fetchWalkability } from "../fetchers/overpass.js";
import { geocodeAddress } from "../geocoding.js";
import { findStopsNearby } from "../data/gtfsIndex.js";
import { findSapsForPoint } from "../data/sapsIndex.js";
import { findPobalForPoint } from "../data/pobalIndex.js";
import { scoreAir } from "./air.js";
import { scoreDeprivation } from "./deprivation.js";
import { scoreFlood } from "./flood.js";
import { scoreHousing } from "./housing.js";
import { scoreTransport } from "./transport.js";
import { scoreWalkability } from "./walkability.js";
import type { FactorResult, GreenScoreResult } from "../types.js";

export const WEIGHTS = {
  walkability: 0.2,
  transport: 0.2,
  housing: 0.2,
  flood: 0.15,
  air: 0.1,
  deprivation: 0.15,
};

export async function computeGreenScore(address: string): Promise<GreenScoreResult> {
  const geocoded = await geocodeAddress(address);
  const { lat, lng } = geocoded.coordinates;
  const { easting, northing } = toIrishGrid(lat, lng);

  const walkabilityPromise = fetchWalkability(lat, lng, geocoded.routingKey).catch(
    () => ({ pois: [], error: "all overpass endpoints failed", fromCache: false }),
  );
  const floodPromise = fetchFloodZones(easting, northing).catch(() => ({
    fluvialCount: -1,
    coastalCount: -1,
  }));

  const walkabilityResult = await walkabilityPromise;
  const walkability = scoreWalkability(
    walkabilityResult.pois,
    walkabilityResult.error,
  );

  const transport = resolveFactor(() => scoreTransport(findStopsNearby(lat, lng, 1.0), true), {
    score: 30,
    fallback: true,
    detail: "Transport data unavailable",
  });

  const housing = resolveFactor(() => scoreHousing(findSapsForPoint(lat, lng)), {
    score: 50,
    fallback: true,
    detail: "Housing data unavailable",
  });

  const flood = scoreFlood(await floodPromise);

  const air = resolveFactor(
    () => scoreAir(findNearestStation(lat, lng, getLoadedEpaStations())),
    {
      score: 75,
      fallback: true,
      detail: "Air quality data unavailable",
    },
  );

  const deprivation = resolveFactor(
    () => scoreDeprivation(findPobalForPoint(lat, lng)),
    {
      score: 50,
      fallback: true,
      detail: "Deprivation data unavailable",
    },
  );

  const factors = {
    walkability,
    transport,
    housing,
    flood,
    air,
    deprivation,
  };

  const total = Math.round(
    factors.walkability.score * WEIGHTS.walkability +
      factors.transport.score * WEIGHTS.transport +
      factors.housing.score * WEIGHTS.housing +
      factors.flood.score * WEIGHTS.flood +
      factors.air.score * WEIGHTS.air +
      factors.deprivation.score * WEIGHTS.deprivation,
  );

  const degradationReasons = Object.entries(factors)
    .filter(([, factor]) => factor.fallback)
    .map(([key]) => `${toLabel(key)} data unavailable`);

  return {
    address,
    resolvedAddress: geocoded.resolvedAddress,
    geocodingSource: geocoded.source,
    coordinates: geocoded.coordinates,
    routingKey: geocoded.routingKey,
    total,
    grade: assignGrade(total),
    degraded: degradationReasons.length > 0,
    degradationReasons,
    factors,
    computedAt: new Date().toISOString(),
  };
}

export function assignGrade(score: number): string {
  if (score >= 90) {
    return "A+";
  }
  if (score >= 80) {
    return "A";
  }
  if (score >= 70) {
    return "B";
  }
  if (score >= 60) {
    return "C";
  }
  if (score >= 50) {
    return "D";
  }
  return "F";
}

function toLabel(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function resolveFactor(
  producer: () => FactorResult,
  fallback: FactorResult,
): FactorResult {
  try {
    return producer();
  } catch {
    return fallback;
  }
}
