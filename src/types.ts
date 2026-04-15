export interface GeoPoint {
  lat: number;
  lon: number;
  displayName: string;
  county: string;
}

export interface IrishGridPoint {
  easting: number;
  northing: number;
}

export interface FetcherResult<T> {
  data: T | null;
  error: string | null;
  mock: boolean;
}

export interface FloodResult {
  inFloodZone: boolean;
  fluvialFeatures: number;
  coastalFeatures: number;
}

export interface WalkabilityData {
  supermarkets: string[];
  schools: string[];
  parks: string[];
  pharmacies: string[];
  cafes_restaurants: string[];
  healthcare: string[];
  gyms: string[];
}

export interface BusRoute {
  route: string;
  stops: string[];
}

export interface TrainStation {
  name: string;
  type: string;
  lines: string[];
}

export interface TransportData {
  bus_routes: BusRoute[];
  train_stations: TrainStation[];
  luas_stops: string[];
}

export interface BerData {
  area: string;
  avg_ber_rating: string;
  pct_a_b_rated: number;
  data_notes: string;
}

export interface AirQualityData {
  nearestStation: string;
  stationCode: string;
  distanceKm: number;
  areaClassification: string;
  stationClassification: string;
  parameter?: string;
}

export interface FactorScore {
  name: string;
  weight: number;
  rawScore: number | null;
  weightedScore: number | null;
  error: string | null;
}

export interface ScoreResponse {
  address: string;
  displayName: string;
  total: number;
  grade: string;
  factors: FactorScore[];
  scoredFactors: 5;
  availableFactors: 5;
  mock: boolean;
  durationMs: number;
  degraded?: boolean;
}

export interface ComputeScoreInput {
  address: string;
  displayName: string;
  durationMs: number;
  mock?: boolean;
  ber: FetcherResult<BerData>;
  flood: FetcherResult<FloodResult>;
  walkability: FetcherResult<WalkabilityData>;
  transport: FetcherResult<TransportData>;
  airQuality: FetcherResult<AirQualityData>;
}
