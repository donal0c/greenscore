import type { FactorResult, PobalDeprivationData } from "../types.js";

export function scoreDeprivation(
  pobal: PobalDeprivationData | null,
): FactorResult {
  if (!pobal) {
    return {
      score: 50,
      fallback: true,
      detail: "Deprivation data unavailable",
    };
  }

  const score = Math.round(
    Math.max(0, Math.min(100, ((pobal.deprivationScore + 50) / 90) * 100)),
  );

  return {
    score,
    fallback: false,
    detail: `${pobal.label} (${pobal.deprivationScore})`,
  };
}
