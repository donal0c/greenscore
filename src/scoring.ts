import type { AirQualityData, BerData, FloodData, MapsData } from './fetchers.js';

const BER_SCORE_MAP: Record<string, number> = {
  A1: 95,
  A2: 95,
  A3: 95,
  B1: 75,
  B2: 75,
  B3: 75,
  C1: 55,
  C2: 55,
  C3: 55,
  D1: 40,
  D2: 40,
  E1: 25,
  E2: 25,
  F: 10,
  G: 10,
};

const FACTOR_WEIGHTS = {
  ber: 0.25,
  flood: 0.2,
  walkability: 0.25,
  transport: 0.2,
  airQuality: 0.1,
} as const;

export interface FactorResult {
  name: string;
  weight: number;
  raw_score: number;
  weighted: number;
  detail: string;
}

export interface ScoreResult {
  address: string;
  total: number;
  grade: string;
  factors: FactorResult[];
  mock: boolean;
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function scoreBer(data: BerData): number {
  return BER_SCORE_MAP[data.area_average.toUpperCase()] ?? 50;
}

function scoreFlood(data: FloodData): number {
  if (data.in_flood_zone) {
    return 20;
  }

  switch ((data.flood_risk ?? 'low').toLowerCase()) {
    case 'low':
      return 100;
    case 'medium':
      return 60;
    case 'high':
      return 20;
    default:
      return 70;
  }
}

function scoreWalkability(data: MapsData): number {
  const count = data.amenity_count ?? data.amenities.length;
  return clampScore((count / 8) * 100);
}

function scoreTransport(data: MapsData): number {
  const count = data.transit_count ?? data.transit_stops?.length ?? 0;
  return clampScore((count / 5) * 100);
}

function scoreAirQuality(data: AirQualityData): number {
  const aqi = data.aqi ?? 70;
  if (aqi <= 50) return 100;
  if (aqi <= 100) return 80;
  if (aqi <= 150) return 60;
  if (aqi <= 200) return 40;
  return 20;
}

function weightedPoints(rawScore: number, weight: number): number {
  return Math.round(rawScore * weight);
}

function getGradeForScore(total: number): string {
  if (total >= 80) return 'A';
  if (total >= 65) return 'B';
  if (total >= 50) return 'C';
  if (total >= 35) return 'D';
  return 'F';
}

function isMockMode(): boolean {
  return process.env.MOCK_MODE === 'true';
}

export function computeScore(
  address: string,
  ber: BerData,
  flood: FloodData,
  walk: MapsData,
  transport: MapsData,
  air: AirQualityData,
): ScoreResult {
  const berScore = scoreBer(ber);
  const floodScore = scoreFlood(flood);
  const walkScore = scoreWalkability(walk);
  const transportScore = scoreTransport(transport);
  const airScore = scoreAirQuality(air);

  const factors: FactorResult[] = [
    {
      name: 'BER Rating',
      weight: FACTOR_WEIGHTS.ber * 100,
      raw_score: berScore,
      weighted: weightedPoints(berScore, FACTOR_WEIGHTS.ber),
      detail: `Area average: ${ber.area_average} (${ber.source})`,
    },
    {
      name: 'Flood Risk',
      weight: FACTOR_WEIGHTS.flood * 100,
      raw_score: floodScore,
      weighted: weightedPoints(floodScore, FACTOR_WEIGHTS.flood),
      detail: `${flood.flood_risk} risk (${flood.source})`,
    },
    {
      name: 'Walkability',
      weight: FACTOR_WEIGHTS.walkability * 100,
      raw_score: walkScore,
      weighted: weightedPoints(walkScore, FACTOR_WEIGHTS.walkability),
      detail: `${walk.amenity_count} amenities within 1km`,
    },
    {
      name: 'Transport',
      weight: FACTOR_WEIGHTS.transport * 100,
      raw_score: transportScore,
      weighted: weightedPoints(transportScore, FACTOR_WEIGHTS.transport),
      detail: `${transport.transit_count ?? transport.transit_stops?.length ?? 0} transit stops nearby`,
    },
    {
      name: 'Air Quality',
      weight: FACTOR_WEIGHTS.airQuality * 100,
      raw_score: airScore,
      weighted: weightedPoints(airScore, FACTOR_WEIGHTS.airQuality),
      detail: `AQI ${air.aqi} - ${air.quality} (${air.station})`,
    },
  ];

  const total = factors.reduce((sum, factor) => sum + factor.weighted, 0);

  return {
    address,
    total,
    grade: getGradeForScore(total),
    factors,
    mock: isMockMode(),
  };
}

export { getGradeForScore };
