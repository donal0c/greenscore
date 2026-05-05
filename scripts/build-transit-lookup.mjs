#!/usr/bin/env node
// Build a spatial grid index of GTFS stops for cheap "stops within 1km"
// lookups at runtime. Each stop is placed in a single 0.05° grid cell; the
// function queries the 3×3 neighbourhood around the target cell, which always
// covers a 1km radius at Irish latitudes (0.05° lng at 53°N ≈ 3.3km).
//
// Output: data/transit-lookup.json
//   { "<latIdx>_<lngIdx>": [{ id, name, lat, lng, routeIds, routeTypes }, ...] }
//
// Run: node scripts/build-transit-lookup.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const CELL_SIZE = 0.05;

function cellKey(lat, lng) {
  const latIdx = Math.floor(lat / CELL_SIZE);
  const lngIdx = Math.floor(lng / CELL_SIZE);
  return `${latIdx}_${lngIdx}`;
}

const stops = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/gtfs-stops.json"), "utf8"),
);

const grid = {};
for (const stop of stops) {
  if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) continue;
  const key = cellKey(stop.lat, stop.lng);
  if (!grid[key]) grid[key] = [];
  grid[key].push({
    id: stop.stopId,
    name: stop.stopName,
    lat: stop.lat,
    lng: stop.lng,
    routeIds: stop.routeIds,
    routeTypes: stop.routeTypes,
  });
}

const outPath = path.join(ROOT, "data/transit-lookup.json");
fs.writeFileSync(
  outPath,
  JSON.stringify({ cellSize: CELL_SIZE, cells: grid }),
);

const bytes = fs.statSync(outPath).size;
const cellCount = Object.keys(grid).length;
console.log(
  `Indexed ${stops.length} stops into ${cellCount} cells (${CELL_SIZE}°) — wrote ${outPath} (${(bytes / 1024 / 1024).toFixed(2)} MB)`,
);
