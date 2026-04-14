import { afterEach, describe, expect, it } from 'vitest';
import { loadFixture } from '../src/mock.js';
import type { AirQualityData, BerData, FloodData, MapsData } from '../src/fetchers.js';
import { computeScore, getGradeForScore } from '../src/scoring.js';

const originalMockMode = process.env.MOCK_MODE;

afterEach(() => {
  if (originalMockMode === undefined) {
    delete process.env.MOCK_MODE;
  } else {
    process.env.MOCK_MODE = originalMockMode;
  }
});

describe('computeScore', () => {
  it('matches the acceptance example for Blackrock Dublin', () => {
    process.env.MOCK_MODE = 'true';

    const ber = loadFixture<BerData>('ber_response.json');
    const flood = { in_flood_zone: false, flood_risk: 'Low', source: 'OPW (mock)' } satisfies FloodData;
    const maps = loadFixture<MapsData>('gemini_maps_response.json');
    const air = loadFixture<AirQualityData>('air_quality_response.json');

    const result = computeScore('Blackrock Dublin', ber, flood, maps, maps, air);

    expect(result.total).toBe(80);
    expect(result.grade).toBe('A');
    expect(result.mock).toBe(true);
    expect(result.factors).toHaveLength(5);
    expect(result.factors.map((factor) => factor.weighted)).toEqual([14, 20, 22, 16, 8]);
  });

  it('falls back safely for unknown or poor inputs', () => {
    process.env.MOCK_MODE = 'false';

    const result = computeScore(
      'Unknown',
      { ber_rating: 'Unknown', ber_score: 0, area_average: 'Z9', source: 'test' },
      { in_flood_zone: true, flood_risk: 'High', source: 'test' },
      { amenities: [], amenity_count: 0, source: 'test' },
      { amenities: [], amenity_count: 0, transit_count: 0, transit_stops: [], source: 'test' },
      { aqi: 230, quality: 'Very Poor', pm25: 40, station: 'test', source: 'test' },
    );

    expect(result.total).toBe(19);
    expect(result.grade).toBe('F');
    expect(result.factors.map((factor) => factor.raw_score)).toEqual([50, 20, 0, 0, 20]);
  });

  it('keeps total aligned with factor weighted scores', () => {
    const result = computeScore(
      'Balanced',
      { ber_rating: 'B1', ber_score: 75, area_average: 'B1', source: 'test' },
      { in_flood_zone: false, flood_risk: 'Medium', source: 'test' },
      {
        amenities: [{ type: 'park', name: 'Park', distance_m: 250 }],
        amenity_count: 8,
        source: 'test',
      },
      {
        amenities: [],
        amenity_count: 0,
        transit_count: 5,
        transit_stops: [{ type: 'dart', name: 'Station', distance_m: 200 }],
        source: 'test',
      },
      { aqi: 90, quality: 'Moderate', pm25: 12, station: 'test', source: 'test' },
    );

    expect(result.total).toBe(result.factors.reduce((sum, factor) => sum + factor.weighted, 0));
    expect(result.grade).toBe('A');
  });
});

describe('getGradeForScore', () => {
  it.each([
    [80, 'A'],
    [65, 'B'],
    [50, 'C'],
    [35, 'D'],
    [34, 'F'],
  ])('maps %i to grade %s', (score, grade) => {
    expect(getGradeForScore(score)).toBe(grade);
  });
});
