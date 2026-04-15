import type { EpaStation, FactorResult } from "../types.js";

export function scoreAir(
  station: (EpaStation & { distanceKm: number }) | null,
): FactorResult {
  if (!station) {
    return {
      score: 75,
      fallback: true,
      detail: "Air quality data unavailable",
    };
  }

  let score = 90;

  if (station.distanceKm < 5) {
    if (station.stationType === "Urban") {
      score = 55;
    } else if (station.stationType === "Suburban") {
      score = 75;
    } else {
      score = 90;
    }
  } else if (station.distanceKm < 15) {
    score = 80;
  }

  return {
    score,
    fallback: false,
    detail: `${station.stationType} monitoring station ${station.distanceKm.toFixed(
      1,
    )}km away`,
  };
}
