import fs from "node:fs";
import path from "node:path";

import { haversineKm } from "../coordinates.js";
import type { EpaStation } from "../types.js";

const EPA_STATIONS_PATH = path.resolve(
  process.cwd(),
  "data/epa-stations.json",
);

let cachedStations: EpaStation[] | null = null;

export function loadEpaStations(): EpaStation[] {
  cachedStations = JSON.parse(
    fs.readFileSync(EPA_STATIONS_PATH, "utf8"),
  ) as EpaStation[];
  return cachedStations;
}

export function getLoadedEpaStations(): EpaStation[] {
  if (!cachedStations) {
    throw new Error("EPA stations not loaded");
  }

  return cachedStations;
}

export function findNearestStation(
  lat: number,
  lng: number,
  stations: EpaStation[],
): EpaStation & { distanceKm: number } {
  let nearest: (EpaStation & { distanceKm: number }) | null = null;

  for (const station of stations) {
    const distanceKm = haversineKm(
      { lat, lng },
      { lat: station.lat, lng: station.lng },
    );

    if (!nearest || distanceKm < nearest.distanceKm) {
      nearest = { ...station, distanceKm };
    }
  }

  if (!nearest) {
    throw new Error("No EPA stations loaded");
  }

  return nearest;
}
