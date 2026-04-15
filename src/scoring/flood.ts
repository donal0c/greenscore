import type { FactorResult } from "../types.js";

export function scoreFlood(counts: {
  fluvialCount: number;
  coastalCount: number;
}): FactorResult {
  if (counts.fluvialCount === -1 || counts.coastalCount === -1) {
    return {
      score: 70,
      fallback: true,
      detail: "Flood data unavailable",
    };
  }

  const hasFluvial = counts.fluvialCount > 0;
  const hasCoastal = counts.coastalCount > 0;

  if (!hasFluvial && !hasCoastal) {
    return {
      score: 100,
      fallback: false,
      detail: "Not in a CFRAM-modelled flood zone",
    };
  }

  if (hasFluvial && hasCoastal) {
    return {
      score: 20,
      fallback: false,
      detail: `${counts.fluvialCount} fluvial + ${counts.coastalCount} coastal flood zones within 500m`,
    };
  }

  if (hasFluvial) {
    return {
      score: 40,
      fallback: false,
      detail: `${counts.fluvialCount} fluvial flood zones within 500m`,
    };
  }

  return {
    score: 60,
    fallback: false,
    detail: `${counts.coastalCount} coastal flood zones within 500m`,
  };
}
