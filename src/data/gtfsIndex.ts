import fs from "node:fs/promises";
import path from "node:path";

import { haversineKm } from "../coordinates.js";
import type { GtfsStop } from "../types.js";

const GTFS_STOPS_PATH = path.resolve(process.cwd(), "data/gtfs-stops.json");

let loadedStops: GtfsStop[] | null = null;

export async function load(): Promise<void> {
  loadedStops = JSON.parse(await fs.readFile(GTFS_STOPS_PATH, "utf8")) as GtfsStop[];
}

export function findStopsNearby(
  lat: number,
  lng: number,
  radiusKm: number,
): GtfsStop[] {
  if (!loadedStops) {
    throw new Error("GTFS index not loaded");
  }

  return loadedStops
    .map((stop) => ({
      ...stop,
      distanceKm: haversineKm({ lat, lng }, { lat: stop.lat, lng: stop.lng }),
    }))
    .filter((stop) => (stop.distanceKm ?? Infinity) <= radiusKm)
    .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
}

export function getLoadedStopCount(): number {
  return loadedStops?.length ?? 0;
}
