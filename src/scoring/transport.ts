import type { FactorResult, GtfsStop } from "../types.js";

export function scoreTransport(
  stops: GtfsStop[],
  dataAvailable = true,
): FactorResult {
  if (!dataAvailable) {
    return {
      score: 30,
      fallback: true,
      detail: "Transport data unavailable",
    };
  }

  const uniqueRouteIds = new Set<string>();
  let hasRail = false;

  for (const stop of stops) {
    for (const routeId of stop.routeIds) {
      uniqueRouteIds.add(routeId);
    }
    if (stop.routeTypes.some((type) => type === 0 || type === 1 || type === 2)) {
      hasRail = true;
    }
  }

  const routeCount = uniqueRouteIds.size;

  let baseScore = 0;
  if (routeCount >= 10) {
    baseScore = 100;
  } else if (routeCount >= 5) {
    baseScore = 70;
  } else if (routeCount >= 2) {
    baseScore = 40;
  } else if (routeCount === 1) {
    baseScore = 20;
  }

  const score = Math.min(100, baseScore + (hasRail ? 20 : 0));

  return {
    score,
    fallback: false,
    detail:
      routeCount === 0
        ? "No public transport routes within 1km"
        : `${routeCount} routes within 1km${hasRail ? " including rail/tram" : ""}`,
  };
}
