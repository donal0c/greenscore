import { GoogleGenAI } from '@google/genai';
import { loadFixture } from './mock.js';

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
  text?: string;
  places?: Array<{ title: string; place_id?: string; uri?: string }>;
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

interface OPWFloodResponse {
  type?: string;
  features?: Array<{ properties?: { FLOOD_TYPE?: string; PROBABILITY?: string; SOURCE?: string } }>;
  in_flood_zone?: boolean;
  flood_risk?: string;
  source?: string;
}

interface GeminiStructuredResponse {
  amenities?: Array<{ type?: string; name?: string; distance_m?: number }>;
  transit_stops?: Array<{ type?: string; name?: string; distance_m?: number }>;
  summary?: string;
}

function isMockMode(): boolean {
  return process.env.MOCK_MODE === 'true';
}

function normalizeAmenityItems(
  items: Array<{ type?: string; name?: string; distance_m?: number }> | undefined,
): Array<{ type: string; name: string; distance_m: number }> {
  return (items ?? [])
    .filter((item) => item.name)
    .map((item) => ({
      type: item.type?.trim() || 'unknown',
      name: item.name?.trim() || 'Unknown',
      distance_m: Math.max(0, Math.round(item.distance_m ?? 0)),
    }));
}

type PartialMapsInput = Omit<Partial<MapsData>, 'amenities' | 'transit_stops'> & {
  amenities?: Array<{ type?: string; name?: string; distance_m?: number }>;
  transit_stops?: Array<{ type?: string; name?: string; distance_m?: number }>;
};

function normalizeMapsData(data: PartialMapsInput): MapsData {
  const amenities = normalizeAmenityItems(data.amenities);
  const transitStops = normalizeAmenityItems(data.transit_stops);

  return {
    text: data.text,
    places: data.places ?? [],
    amenities,
    transit_stops: transitStops,
    amenity_count: data.amenity_count ?? amenities.length,
    transit_count: data.transit_count ?? transitStops.length,
    source: data.source ?? 'default',
  };
}

function normalizeFloodResponse(raw: OPWFloodResponse): FloodData {
  if (typeof raw.in_flood_zone === 'boolean' && raw.flood_risk) {
    return {
      in_flood_zone: raw.in_flood_zone,
      flood_risk: raw.flood_risk,
      source: raw.source ?? 'OPW',
    };
  }

  const hasFeatures = (raw.features?.length ?? 0) > 0;
  return {
    in_flood_zone: hasFeatures,
    flood_risk: hasFeatures ? 'Medium' : 'Low',
    source: raw.source ?? 'OPW',
  };
}

async function fetchGeminiNeighborhoodData(address: string): Promise<GeminiStructuredResponse | null> {
  const apiKey = process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return null;
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: 'gemini-2.0-flash-001',
    contents: `Estimate local sustainability context for this Irish address.\nAddress: ${address}\nReturn JSON only.\nInclude up to 10 walkable amenities within 1km and up to 8 nearby public transport stops.\nUse this exact shape: {"summary":"string","amenities":[{"type":"string","name":"string","distance_m":number}],"transit_stops":[{"type":"string","name":"string","distance_m":number}]}.`,
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    return null;
  }

  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/\s*```$/i, '');
  return JSON.parse(cleaned) as GeminiStructuredResponse;
}

function defaultBerData(): BerData {
  return {
    ber_rating: 'C2',
    ber_score: 50,
    area_average: 'C2',
    source: 'default',
  };
}

function defaultFloodData(): FloodData {
  return {
    in_flood_zone: false,
    flood_risk: 'Low',
    source: 'default',
  };
}

function defaultWalkabilityData(): MapsData {
  return normalizeMapsData({
    amenities: [],
    amenity_count: 5,
    source: 'default',
  });
}

function defaultTransportData(): MapsData {
  return normalizeMapsData({
    amenities: [],
    transit_stops: [],
    amenity_count: 0,
    transit_count: 3,
    source: 'default',
  });
}

function defaultAirQualityData(): AirQualityData {
  return {
    aqi: 70,
    quality: 'Moderate',
    pm25: 12,
    station: 'nearest',
    source: 'default',
  };
}

export async function fetchBer(_address: string): Promise<BerData> {
  if (isMockMode()) {
    return loadFixture<BerData>('ber_response.json');
  }

  console.warn('BER: real API not implemented, using default');
  return defaultBerData();
}

export async function fetchFloodRisk(_address: string): Promise<FloodData> {
  if (isMockMode()) {
    return normalizeFloodResponse(loadFixture<OPWFloodResponse>('flood_response.json'));
  }

  console.warn('Flood: real API not implemented, using default');
  return defaultFloodData();
}

export async function fetchWalkability(address: string): Promise<MapsData> {
  if (isMockMode()) {
    return normalizeMapsData(loadFixture<MapsData>('gemini_maps_response.json'));
  }

  try {
    const data = await fetchGeminiNeighborhoodData(address);
    if (!data) {
      return defaultWalkabilityData();
    }

    return normalizeMapsData({
      text: data.summary,
      amenities: data.amenities,
      source: 'Gemini Maps estimate',
    });
  } catch (error) {
    console.warn('Walkability: Gemini estimate failed, using default', error);
    return defaultWalkabilityData();
  }
}

export async function fetchTransport(address: string): Promise<MapsData> {
  if (isMockMode()) {
    return normalizeMapsData(loadFixture<MapsData>('gemini_maps_response.json'));
  }

  try {
    const data = await fetchGeminiNeighborhoodData(address);
    if (!data) {
      return defaultTransportData();
    }

    return normalizeMapsData({
      text: data.summary,
      transit_stops: data.transit_stops,
      transit_count: data.transit_stops?.length,
      source: 'Gemini Maps estimate',
    });
  } catch (error) {
    console.warn('Transport: Gemini estimate failed, using default', error);
    return defaultTransportData();
  }
}

export async function fetchAirQuality(_address: string): Promise<AirQualityData> {
  if (isMockMode()) {
    return loadFixture<AirQualityData>('air_quality_response.json');
  }

  console.warn('AirQuality: real EPA data unavailable, using default AQI 70');
  return defaultAirQualityData();
}

export { isMockMode, normalizeFloodResponse, normalizeMapsData };
