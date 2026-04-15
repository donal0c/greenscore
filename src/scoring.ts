import type {
  AirQualityData,
  BerData,
  ComputeScoreInput,
  FactorScore,
  FloodResult,
  ScoreResponse,
  TransportData,
  WalkabilityData,
} from "./types.js";

const WEIGHTS = {
  ber: 0.25,
  flood: 0.2,
  walkability: 0.25,
  transport: 0.2,
  airQuality: 0.1,
} as const;

const FALLBACKS = {
  ber: 70,
  flood: 70,
  walkability: 50,
  transport: 0,
  airQuality: 70,
} as const;

export function scoreBer(data: BerData | null): number {
  if (!data) {
    return FALLBACKS.ber;
  }
  if (data.pct_a_b_rated >= 50) {
    return 90;
  }
  if (data.pct_a_b_rated >= 30) {
    return 70;
  }
  if (data.pct_a_b_rated >= 15) {
    return 55;
  }
  return 40;
}

export function scoreFlood(data: FloodResult | null): number {
  if (!data) {
    return FALLBACKS.flood;
  }
  if (data.fluvialFeatures > 0 && data.coastalFeatures > 0) {
    return 20;
  }
  if (data.fluvialFeatures > 0) {
    return 40;
  }
  if (data.coastalFeatures > 0) {
    return 60;
  }
  return 100;
}

export function scoreWalkability(data: WalkabilityData | null): number {
  if (!data) {
    return FALLBACKS.walkability;
  }

  const arrays = [
    data.supermarkets,
    data.schools,
    data.parks,
    data.pharmacies,
    data.cafes_restaurants,
    data.healthcare,
    data.gyms,
  ];

  let points = 0;
  for (const items of arrays) {
    if (items.length >= 1) {
      points += 1;
    }
    if (items.length >= 5) {
      points += 0.5;
    }
  }

  return Math.min(100, Math.round((points / 10.5) * 100 + 5));
}

export function scoreTransport(data: TransportData | null): number {
  if (!data) {
    return FALLBACKS.transport;
  }

  const hasTrain = data.train_stations.some((station) =>
    /dart|luas|rail|train|commuter/i.test(`${station.type} ${station.lines.join(" ")}`),
  ) || data.luas_stops.length > 0;

  const hasGenericBus =
    data.bus_routes.length > 0 &&
    data.bus_routes.every((route) => /multiple routes available|detected/i.test(route.route));
  const hasSpecificBus = data.bus_routes.some(
    (route) => route.route.trim() && !/multiple routes available|detected/i.test(route.route),
  );

  if (hasTrain) {
    if (hasSpecificBus) {
      return 90;
    }
    if (hasGenericBus) {
      return 80;
    }
    return 70;
  }

  if (hasSpecificBus) {
    return 20;
  }

  if (hasGenericBus) {
    return 10;
  }

  return 0;
}

export function scoreAirQuality(data: AirQualityData | null): number {
  if (!data) {
    return FALLBACKS.airQuality;
  }

  if (data.distanceKm > 20) {
    return 80;
  }

  if (data.distanceKm > 5) {
    return 75;
  }

  if (/rural/i.test(data.areaClassification) && /background/i.test(data.stationClassification)) {
    return 90;
  }

  if (/suburban/i.test(data.areaClassification)) {
    return 75;
  }

  if (/urban/i.test(data.areaClassification)) {
    return 60;
  }

  return 70;
}

export function gradeForScore(score: number): string {
  if (score >= 80) {
    return "A";
  }
  if (score >= 65) {
    return "B";
  }
  if (score >= 50) {
    return "C";
  }
  if (score >= 35) {
    return "D";
  }
  return "F";
}

function buildFactor(
  name: string,
  weight: number,
  rawScore: number,
  error: string | null,
): FactorScore {
  return {
    name,
    weight,
    rawScore,
    weightedScore: rawScore * weight,
    error,
  };
}

export function computeScore(input: ComputeScoreInput): ScoreResponse {
  const factors = [
    buildFactor("BER / Energy", WEIGHTS.ber, scoreBer(input.ber.data), input.ber.error),
    buildFactor("Flood Risk", WEIGHTS.flood, scoreFlood(input.flood.data), input.flood.error),
    buildFactor(
      "Walkability",
      WEIGHTS.walkability,
      scoreWalkability(input.walkability.data),
      input.walkability.error,
    ),
    buildFactor(
      "Public Transport",
      WEIGHTS.transport,
      scoreTransport(input.transport.data),
      input.transport.error,
    ),
    buildFactor(
      "Air Quality",
      WEIGHTS.airQuality,
      scoreAirQuality(input.airQuality.data),
      input.airQuality.error,
    ),
  ];

  const total = Math.round(
    factors.reduce((sum, factor) => sum + (factor.weightedScore ?? 0), 0),
  );
  const degraded = [input.ber, input.flood, input.walkability, input.transport, input.airQuality]
    .some((result) => result.error !== null || result.data === null);

  return {
    address: input.address,
    displayName: input.displayName,
    total,
    grade: gradeForScore(total),
    factors,
    scoredFactors: 5,
    availableFactors: 5,
    mock: input.mock ?? false,
    durationMs: input.durationMs,
    degraded: degraded || undefined,
  };
}
