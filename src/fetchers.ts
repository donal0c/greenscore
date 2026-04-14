import { loadFixture } from './mock.js';

const MOCK_MODE = process.env.MOCK_MODE === 'true';

export interface BerData {
  ber_rating: string;
  ber_score: number;
  area_average: string;
  source: string;
}

export interface FloodData {
  in_flood_zone: boolean;
  flood_risk: string;
  source: string;
}

export interface MapsData {
  amenities: Array<{ type: string; name: string; distance_m: number }>;
  transit_stops?: Array<{ type: string; name: string; distance_m: number }>;
  amenity_count: number;
  transit_count?: number;
  source: string;
}

export interface AirQualityData {
  aqi: number;
  quality: string;
  pm25: number;
  station: string;
  source: string;
}

export async function fetchBer(_address: string): Promise<BerData> {
  if (MOCK_MODE) {
    return loadFixture<BerData>('ber_response.json');
  }
  // TODO: real SEAI BER API call
  console.warn('BER: real API not implemented, using default');
  return { ber_rating: 'C2', ber_score: 50, area_average: 'C2', source: 'default' };
}

interface OPWFloodResponse {
  type?: string;
  features?: Array<{ properties?: { FLOOD_TYPE?: string; PROBABILITY?: string; SOURCE?: string } }>;
  in_flood_zone?: boolean;
  flood_risk?: string;
  source?: string;
}

export async function fetchFloodRisk(_address: string): Promise<FloodData> {
  if (MOCK_MODE) {
    const raw = loadFixture<OPWFloodResponse>('flood_response.json');
    // Handle GeoJSON format from OPW fixture
    if (raw.type === 'FeatureCollection') {
      const hasFeatures = (raw.features?.length ?? 0) > 0;
      return {
        in_flood_zone: hasFeatures,
        flood_risk: hasFeatures ? 'Medium' : 'Low',
        source: 'OPW (mock)',
      };
    }
    return raw as unknown as FloodData;
  }
  // TODO: real OPW flood API call
  console.warn('Flood: real API not implemented, using default');
  return { in_flood_zone: false, flood_risk: 'Low', source: 'default' };
}

export async function fetchWalkability(_address: string): Promise<MapsData> {
  if (MOCK_MODE) {
    return loadFixture<MapsData>('gemini_maps_response.json');
  }
  // TODO: Gemini Maps grounding for amenities within 1km
  console.warn('Walkability: real API not implemented, using default');
  return { amenities: [], amenity_count: 5, source: 'default' };
}

export async function fetchTransport(_address: string): Promise<MapsData> {
  if (MOCK_MODE) {
    // reuse maps fixture but read transit data
    const data = loadFixture<MapsData>('gemini_maps_response.json');
    return { ...data, transit_count: data.transit_count ?? data.transit_stops?.length ?? 4 };
  }
  // TODO: Gemini Maps grounding for transit stops within 1km
  console.warn('Transport: real API not implemented, using default');
  return { amenities: [], amenity_count: 0, transit_count: 3, source: 'default' };
}

export async function fetchAirQuality(_address: string): Promise<AirQualityData> {
  if (MOCK_MODE) {
    return loadFixture<AirQualityData>('air_quality_response.json');
  }
  // TODO: real EPA air quality API call
  console.warn('AirQuality: real API not implemented, using default AQI 70');
  return { aqi: 70, quality: 'Moderate', pm25: 12, station: 'nearest', source: 'default' };
}
