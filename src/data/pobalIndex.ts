import fs from "node:fs/promises";
import path from "node:path";

import { createSpatialLookup } from "./spatial.js";
import type {
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  PobalDeprivationData,
} from "../types.js";

const POBAL_DATA_PATH = path.resolve(process.cwd(), "data/pobal-deprivation.json");
const ED_BOUNDARIES_PATH = path.resolve(
  process.cwd(),
  "data/electoral-divisions.geojson",
);

let pobalByEdId: Map<string, PobalDeprivationData> | null = null;
let lookup:
  | {
      find(lat: number, lng: number): GeoJsonFeature<Record<string, unknown>> | null;
    }
  | null = null;

export async function load(): Promise<void> {
  const [pobalRaw, geojsonRaw] = await Promise.all([
    fs.readFile(POBAL_DATA_PATH, "utf8"),
    fs.readFile(ED_BOUNDARIES_PATH, "utf8"),
  ]);

  const pobalData = JSON.parse(pobalRaw) as PobalDeprivationData[];
  const geojson = JSON.parse(geojsonRaw) as GeoJsonFeatureCollection<Record<string, unknown>>;

  pobalByEdId = new Map(pobalData.map((record) => [record.edId, record]));
  lookup = createSpatialLookup(geojson.features);
}

export function findPobalForPoint(
  lat: number,
  lng: number,
): PobalDeprivationData | null {
  if (!pobalByEdId || !lookup) {
    throw new Error("Pobal index not loaded");
  }

  const feature = lookup.find(lat, lng);
  if (!feature) {
    return null;
  }

  const edId = String(feature.properties.ED_ID_STR ?? "");
  return pobalByEdId.get(edId) ?? null;
}

export function getLoadedPobalCount(): number {
  return pobalByEdId?.size ?? 0;
}
