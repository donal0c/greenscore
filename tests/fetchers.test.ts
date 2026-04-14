import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchAirQuality,
  fetchBer,
  fetchFloodRisk,
  fetchTransport,
  fetchWalkability,
  normalizeFloodResponse,
  normalizeMapsData,
} from '../src/fetchers.js';

const originalEnv = {
  MOCK_MODE: process.env.MOCK_MODE,
  GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
};

afterEach(() => {
  if (originalEnv.MOCK_MODE === undefined) {
    delete process.env.MOCK_MODE;
  } else {
    process.env.MOCK_MODE = originalEnv.MOCK_MODE;
  }

  if (originalEnv.GOOGLE_API_KEY === undefined) {
    delete process.env.GOOGLE_API_KEY;
  } else {
    process.env.GOOGLE_API_KEY = originalEnv.GOOGLE_API_KEY;
  }

  vi.restoreAllMocks();
});

describe('fetchers in mock mode', () => {
  it('returns the BER fixture', async () => {
    process.env.MOCK_MODE = 'true';

    await expect(fetchBer('Blackrock Dublin')).resolves.toMatchObject({
      ber_rating: 'C1',
      area_average: 'C2',
      source: 'SEAI BER Research Tool',
    });
  });

  it('normalizes the flood fixture into low risk data', async () => {
    process.env.MOCK_MODE = 'true';

    await expect(fetchFloodRisk('Blackrock Dublin')).resolves.toEqual({
      in_flood_zone: false,
      flood_risk: 'Low',
      source: 'OPW (mock — no flood zone)',
    });
  });

  it('returns normalized maps data for walkability and transport', async () => {
    process.env.MOCK_MODE = 'true';

    const [walkability, transport] = await Promise.all([
      fetchWalkability('Blackrock Dublin'),
      fetchTransport('Blackrock Dublin'),
    ]);

    expect(walkability.amenity_count).toBe(7);
    expect(walkability.amenities).toHaveLength(6);
    expect(transport.transit_count).toBe(4);
    expect(transport.transit_stops).toHaveLength(4);
    expect(walkability.source).toBe('Gemini Maps (mock)');
  });

  it('returns the air quality fixture', async () => {
    process.env.MOCK_MODE = 'true';

    await expect(fetchAirQuality('Blackrock Dublin')).resolves.toMatchObject({
      aqi: 52,
      quality: 'Moderate',
      station: 'Dublin Rathmines',
    });
  });
});

describe('fetchers in fallback mode', () => {
  it('uses deterministic defaults when real APIs are unavailable', async () => {
    process.env.MOCK_MODE = 'false';
    delete process.env.GOOGLE_API_KEY;
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const [ber, flood, walkability, transport, air] = await Promise.all([
      fetchBer('Unknown'),
      fetchFloodRisk('Unknown'),
      fetchWalkability('Unknown'),
      fetchTransport('Unknown'),
      fetchAirQuality('Unknown'),
    ]);

    expect(ber.area_average).toBe('C2');
    expect(flood.flood_risk).toBe('Low');
    expect(walkability.amenity_count).toBe(5);
    expect(transport.transit_count).toBe(3);
    expect(air.aqi).toBe(70);
  });
});

describe('normalization helpers', () => {
  it('normalizes GeoJSON flood responses', () => {
    expect(
      normalizeFloodResponse({
        type: 'FeatureCollection',
        features: [{ properties: { PROBABILITY: 'HIGH' } }],
        source: 'OPW',
      }),
    ).toEqual({
      in_flood_zone: true,
      flood_risk: 'Medium',
      source: 'OPW',
    });
  });

  it('fills counts from the item arrays when counts are missing', () => {
    const data = normalizeMapsData({
      amenities: [{ type: 'park', name: 'Blackrock Park', distance_m: 620 }],
      transit_stops: [{ type: 'dart', name: 'Blackrock DART', distance_m: 200 }],
      source: 'test',
    });

    expect(data.amenity_count).toBe(1);
    expect(data.transit_count).toBe(1);
    expect(data.amenities[0]?.distance_m).toBe(620);
  });
});
