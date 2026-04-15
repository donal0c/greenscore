import fs from "node:fs";
import path from "node:path";

import { parse } from "csv-parse";
import unzipper from "unzipper";

import type { GtfsStop } from "../src/types.js";
import {
  dataDir,
  downloadToFile,
  ensureDir,
  logProgress,
  tempDir,
  toNumber,
  writeJson,
} from "./_common.js";

const GTFS_URL = "https://www.transportforireland.ie/transitData/Data/GTFS_All.zip";
const ZIP_PATH = path.join(tempDir, "GTFS_All.zip");
const OUTPUT_PATH = path.join(dataDir, "gtfs-stops.json");

async function main(): Promise<void> {
  await ensureDir(tempDir);
  console.log(`Downloading GTFS archive from ${GTFS_URL}...`);
  await downloadToFile(GTFS_URL, ZIP_PATH);

  const zip = await unzipper.Open.file(ZIP_PATH);

  const routesById = await parseRoutes(zip);
  const routeByTripId = await parseTrips(zip);
  const serviceByStopId = await parseStopTimes(zip, routeByTripId, routesById);
  const stops = await parseStops(zip, serviceByStopId);

  await writeJson(OUTPUT_PATH, stops);
  await fs.promises.rm(ZIP_PATH, { force: true });

  console.log(`GTFS build complete: ${stops.length.toLocaleString()} stops written to ${OUTPUT_PATH}`);
}

async function parseRoutes(
  zip: unzipper.CentralDirectory,
): Promise<Map<string, { routeType: number }>> {
  const routes = new Map<string, { routeType: number }>();
  let count = 0;

  for await (const record of iterateCsv(zip, "routes.txt")) {
    const routeId = record.route_id;
    if (!routeId) {
      continue;
    }

    routes.set(routeId, { routeType: toNumber(record.route_type) });
    count += 1;
  }

  console.log(`Parsed ${count.toLocaleString()} GTFS routes`);
  return routes;
}

async function parseTrips(
  zip: unzipper.CentralDirectory,
): Promise<Map<string, string>> {
  const tripToRouteId = new Map<string, string>();
  let count = 0;

  for await (const record of iterateCsv(zip, "trips.txt")) {
    if (!record.trip_id || !record.route_id) {
      continue;
    }

    tripToRouteId.set(record.trip_id, record.route_id);
    count += 1;
    logProgress("Trips", count, 250000);
  }

  console.log(`Parsed ${count.toLocaleString()} GTFS trips`);
  return tripToRouteId;
}

async function parseStopTimes(
  zip: unzipper.CentralDirectory,
  routeByTripId: Map<string, string>,
  routesById: Map<string, { routeType: number }>,
): Promise<Map<string, { routeIds: Set<string>; routeTypes: Set<number> }>> {
  const serviceByStopId = new Map<
    string,
    { routeIds: Set<string>; routeTypes: Set<number> }
  >();
  let count = 0;

  for await (const record of iterateCsv(zip, "stop_times.txt")) {
    const tripId = record.trip_id;
    const stopId = record.stop_id;

    if (!tripId || !stopId) {
      continue;
    }

    const routeId = routeByTripId.get(tripId);
    if (!routeId) {
      continue;
    }

    const route = routesById.get(routeId);
    const current =
      serviceByStopId.get(stopId) ??
      { routeIds: new Set<string>(), routeTypes: new Set<number>() };

    current.routeIds.add(routeId);
    if (route) {
      current.routeTypes.add(route.routeType);
    }

    serviceByStopId.set(stopId, current);
    count += 1;
    logProgress("Stop times", count, 1_000_000);
  }

  console.log(`Parsed ${count.toLocaleString()} GTFS stop_times rows`);
  return serviceByStopId;
}

async function parseStops(
  zip: unzipper.CentralDirectory,
  serviceByStopId: Map<string, { routeIds: Set<string>; routeTypes: Set<number> }>,
): Promise<GtfsStop[]> {
  const stops: GtfsStop[] = [];
  let count = 0;

  for await (const record of iterateCsv(zip, "stops.txt")) {
    if (!record.stop_id || !record.stop_name) {
      continue;
    }

    const services = serviceByStopId.get(record.stop_id);
    const routeIds = services ? [...services.routeIds].sort() : [];
    const routeTypes = services
      ? [...services.routeTypes].sort((a, b) => a - b)
      : [];

    stops.push({
      stopId: record.stop_id,
      stopName: record.stop_name,
      lat: toNumber(record.stop_lat),
      lng: toNumber(record.stop_lon),
      routeIds,
      routeTypes,
    });

    count += 1;
    logProgress("Stops", count, 10000);
  }

  console.log(`Parsed ${count.toLocaleString()} GTFS stops`);
  return stops;
}

async function* iterateCsv(
  zip: unzipper.CentralDirectory,
  entryName: string,
): AsyncGenerator<Record<string, string>> {
  const entry = zip.files.find((file) => file.path === entryName);

  if (!entry) {
    throw new Error(`Missing ${entryName} in GTFS archive`);
  }

  const parser = entry
    .stream()
    .pipe(parse({ columns: true, bom: true, skip_empty_lines: true }));

  for await (const record of parser) {
    yield record as Record<string, string>;
  }
}

main().catch(async (error: unknown) => {
  console.error("GTFS build failed:", error instanceof Error ? error.message : error);
  await fs.promises.rm(ZIP_PATH, { force: true }).catch(() => undefined);
  process.exit(1);
});
