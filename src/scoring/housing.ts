import type { FactorResult, SapsHousingData } from "../types.js";

export function scoreHousing(saps: SapsHousingData | null): FactorResult {
  if (!saps) {
    return {
      score: 50,
      fallback: true,
      detail: "Housing data unavailable",
    };
  }

  if (saps.total === 0) {
    return {
      score: 50,
      fallback: true,
      detail: "Total dwellings is zero",
    };
  }

  const post2001 = saps.y2001to2010 + saps.y2011to2015 + saps.y2016plus;
  const pre1960 = saps.pre1919 + saps.y1919to1945 + saps.y1946to1960;
  const pctPost2001 = post2001 / saps.total;
  const pctPre1960 = pre1960 / saps.total;
  const raw = pctPost2001 * 240 - pctPre1960 * 90;
  const score = Math.round(Math.max(0, Math.min(100, raw)));

  return {
    score,
    fallback: false,
    detail: `${Math.round(pctPost2001 * 100)}% built since 2001, ${Math.round(
      pctPre1960 * 100,
    )}% built before 1960`,
  };
}
