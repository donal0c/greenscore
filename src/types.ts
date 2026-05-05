export interface LatLng {
  lat: number;
  lng: number;
}

export interface IrishGrid {
  easting: number;
  northing: number;
}

export interface RoutingKey {
  key: string;
  town: string;
  county: string;
  lat: number;
  lng: number;
}

export interface EpaStation {
  stationId: string;
  name: string;
  lat: number;
  lng: number;
  stationType: string;
  distanceKm?: number;
}

export interface GtfsStop {
  stopId: string;
  stopName: string;
  lat: number;
  lng: number;
  routeIds: string[];
  routeTypes: number[];
  distanceKm?: number;
}

export interface SapsHousingData {
  smallAreaId: string;
  pre1919: number;
  y1919to1945: number;
  y1946to1960: number;
  y1961to1970: number;
  y1971to1980: number;
  y1981to1990: number;
  y1991to2000: number;
  y2001to2010: number;
  y2011to2015: number;
  y2016plus: number;
  notStated: number;
  total: number;
}

export interface PobalDeprivationData {
  edId: string;
  edName: string;
  deprivationScore: number;
  category: number;
  label: string;
}

export interface FactorResult {
  score: number;
  fallback: boolean;
  detail: string;
}

export interface GreenScoreResult {
  address: string;
  resolvedAddress: string;
  geocodingSource: "nominatim" | "routing-key-area" | "routing-key-fallback";
  coordinates: LatLng;
  routingKey: string;
  total: number;
  grade: string;
  degraded: boolean;
  degradationReasons: string[];
  factors: {
    walkability: FactorResult;
    transport: FactorResult;
    housing: FactorResult;
    flood: FactorResult;
    air: FactorResult;
    deprivation: FactorResult;
  };
  computedAt: string;
}

export interface OverpassPoi {
  id: number;
  lat: number;
  lon: number;
  tags: {
    name?: string;
    amenity?: string;
    shop?: string;
    leisure?: string;
  };
}

export interface GeocodingResult {
  coordinates: LatLng;
  routingKey: string;
  resolvedAddress: string;
  source: "nominatim" | "routing-key-area" | "routing-key-fallback";
}

export interface FloodResult {
  fluvialCount: number;
  coastalCount: number;
  inFloodZone: boolean;
}

export interface OverpassResult {
  pois: OverpassPoi[];
  error: string | null;
  fromCache: boolean;
}

export interface CframFeatureCollection {
  type: "FeatureCollection";
  features: Array<{ type: "Feature"; geometry: object; properties: object }>;
}

export interface GeoJsonPolygonGeometry {
  type: "Polygon";
  coordinates: number[][][];
}

export interface GeoJsonMultiPolygonGeometry {
  type: "MultiPolygon";
  coordinates: number[][][][];
}

export interface GeoJsonFeature<TProperties = Record<string, unknown>> {
  type: "Feature";
  geometry: GeoJsonPolygonGeometry | GeoJsonMultiPolygonGeometry;
  properties: TProperties;
}

export interface GeoJsonFeatureCollection<TProperties = Record<string, unknown>> {
  type: "FeatureCollection";
  features: Array<GeoJsonFeature<TProperties>>;
}
