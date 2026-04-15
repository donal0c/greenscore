import fs from "node:fs/promises";
import path from "node:path";

import { createSpatialLookup } from "./spatial.js";
import type {
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  SapsHousingData,
} from "../types.js";

const SAPS_DATA_PATH = path.resolve(process.cwd(), "data/saps-housing.json");
const SMALL_AREAS_PATH = path.resolve(process.cwd(), "data/small-areas.geojson");

let sapsByGuid: Map<string, SapsHousingData> | null = null;
let lookup:
  | {
      find(lat: number, lng: number): GeoJsonFeature<Record<string, unknown>> | null;
    }
  | null = null;

export async function load(): Promise<void> {
  const [sapsRaw, geojsonRaw] = await Promise.all([
    fs.readFile(SAPS_DATA_PATH, "utf8"),
    fs.readFile(SMALL_AREAS_PATH, "utf8"),
  ]);

  const sapsData = JSON.parse(sapsRaw) as SapsHousingData[];
  const geojson = JSON.parse(geojsonRaw) as GeoJsonFeatureCollection<Record<string, unknown>>;

  sapsByGuid = new Map(sapsData.map((record) => [record.smallAreaId, record]));
  lookup = createSpatialLookup(geojson.features);
}

export function findSapsForPoint(lat: number, lng: number): SapsHousingData | null {
  if (!sapsByGuid || !lookup) {
    throw new Error("SAPS index not loaded");
  }

  const feature = lookup.find(lat, lng);
  if (!feature) {
    return null;
  }

  const guid = String(feature.properties.GUID ?? "");
  return sapsByGuid.get(guid) ?? null;
}

export function getLoadedSapsCount(): number {
  return sapsByGuid?.size ?? 0;
}
