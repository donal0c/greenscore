import type { BerData, FloodData, MapsData, AirQualityData } from './fetchers.js';

// BER rating → score (0–100)
const BER_SCORE_MAP: Record<string, number> = {
  A1: 95, A2: 95, A3: 95,
  B1: 75, B2: 75, B3: 75,
  C1: 55, C2: 55, C3: 55,
  D1: 40, D2: 40,
  E1: 25, E2: 25,
  F: 10, G: 10,
};

function scoreBer(data: BerData): number {
  return BER_SCORE_MAP[data.area_average.toUpperCase()] ?? 50;
}

function scoreFlood(data: FloodData): number {
  if (data.in_flood_zone) return 20;
  const risk = data.flood_risk?.toLowerCase() ?? 'low';
  if (risk === 'low') return 100;
  if (risk === 'medium') return 60;
  if (risk === 'high') return 20;
  return 70;
}

function scoreWalkability(data: MapsData): number {
  // 8+ amenities = 100, scales down
  const count = data.amenity_count ?? data.amenities?.length ?? 0;
  return Math.min(100, Math.round((count / 8) * 100));
}

function scoreTransport(data: MapsData): number {
  const count = data.transit_count ?? data.amenity_count ?? 0;
  // 5+ stops = 100
  return Math.min(100, Math.round((count / 5) * 100));
}

function scoreAirQuality(data: AirQualityData): number {
  // AQI 0-50 = 100, 51-100 = 80, 101-150 = 60, 151-200 = 40, 200+ = 20
  const aqi = data.aqi ?? 70;
  if (aqi <= 50) return 100;
  if (aqi <= 100) return 80;
  if (aqi <= 150) return 60;
  if (aqi <= 200) return 40;
  return 20;
}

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

export function computeScore(
  address: string,
  ber: BerData,
  flood: FloodData,
  walk: MapsData,
  transport: MapsData,
  air: AirQualityData,
): ScoreResult {
  const mock = process.env.MOCK_MODE === 'true';

  const berScore = scoreBer(ber);
  const floodScore = scoreFlood(flood);
  const walkScore = scoreWalkability(walk);
  const transportScore = scoreTransport(transport);
  const airScore = scoreAirQuality(air);

  const total = Math.round(
    berScore * 0.25 +
    floodScore * 0.20 +
    walkScore * 0.25 +
    transportScore * 0.20 +
    airScore * 0.10
  );

  const grade =
    total >= 80 ? 'A' :
    total >= 65 ? 'B' :
    total >= 50 ? 'C' :
    total >= 35 ? 'D' : 'F';

  return {
    address,
    total,
    grade,
    mock,
    factors: [
      {
        name: 'BER Rating',
        weight: 25,
        raw_score: berScore,
        weighted: Math.round(berScore * 0.25),
        detail: `Area average: ${ber.area_average} (${ber.source})`,
      },
      {
        name: 'Flood Risk',
        weight: 20,
        raw_score: floodScore,
        weighted: Math.round(floodScore * 0.20),
        detail: `${flood.flood_risk} risk (${flood.source})`,
      },
      {
        name: 'Walkability',
        weight: 25,
        raw_score: walkScore,
        weighted: Math.round(walkScore * 0.25),
        detail: `${walk.amenity_count} amenities within 1km`,
      },
      {
        name: 'Transport',
        weight: 20,
        raw_score: transportScore,
        weighted: Math.round(transportScore * 0.20),
        detail: `${transport.transit_count ?? transport.amenity_count} transit stops nearby`,
      },
      {
        name: 'Air Quality',
        weight: 10,
        raw_score: airScore,
        weighted: Math.round(airScore * 0.10),
        detail: `AQI ${air.aqi} — ${air.quality} (${air.station})`,
      },
    ],
  };
}
