#!/usr/bin/env node
// Pre-compute a stops-by-routing-key index so the Netlify Function can do a
// cheap routing-key lookup instead of bundling the full 3MB gtfs-stops.json.
//
// For each Eircode routing key, we include every GTFS stop within ROUTING_RADIUS_KM
// of the routing key centroid. The function then filters further by actual
// query radius (1km) using haversine. ROUTING_RADIUS_KM is generous (20km)
// so that addresses at the edge of a large rural routing area still see all
// stops within 1km of them.
//
// Run locally (not during Netlify build):
//   node scripts/build-transit-index.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const ROUTING_RADIUS_KM = 20;

function haversineKm(a, b) {
  const R = 6371;
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function extractLatLng(fields) {
  for (let i = 0; i < fields.length - 1; i += 1) {
    const latStr = fields[i]?.trim();
    const lngStr = fields[i + 1]?.trim();
    if (!latStr || !lngStr) continue;
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat !== 0 &&
      lng !== 0 &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }
  return null;
}

function parseRoutingKeys(tsv) {
  const out = [];
  for (const line of tsv.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const fields = trimmed.split("\t");
    if (fields[0]?.toLowerCase() === "key" || fields[1]?.toLowerCase() === "key") {
      continue;
    }
    let record = null;
    if (fields[0] === "IE" && /^[A-Z0-9]{3}$/.test(fields[1] ?? "")) {
      const latLng = extractLatLng(fields.slice(2));
      if (!latLng) continue;
      record = { key: fields[1].toUpperCase(), lat: latLng.lat, lng: latLng.lng };
    } else if (/^[A-Z0-9]{3}$/.test(fields[0] ?? "") && fields.length >= 5) {
      const lat = Number(fields[3]);
      const lng = Number(fields[4]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        record = { key: fields[0].toUpperCase(), lat, lng };
      }
    }
    if (record) out.push(record);
  }
  return out;
}

const stops = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/gtfs-stops.json"), "utf8"),
);
const tsv = fs.readFileSync(
  path.join(ROOT, "data/eircode-routing-keys.tsv"),
  "utf8",
);
const keys = parseRoutingKeys(tsv);

console.log(
  `Parsed ${stops.length} stops and ${keys.length} routing keys. Radius: ${ROUTING_RADIUS_KM}km.`,
);

const index = {};
for (const rec of keys) {
  const bucket = [];
  for (const stop of stops) {
    const d = haversineKm(
      { lat: rec.lat, lng: rec.lng },
      { lat: stop.lat, lng: stop.lng },
    );
    if (d <= ROUTING_RADIUS_KM) {
      bucket.push({
        id: stop.stopId,
        name: stop.stopName,
        lat: stop.lat,
        lng: stop.lng,
        routeIds: stop.routeIds,
        routeTypes: stop.routeTypes,
      });
    }
  }
  index[rec.key] = bucket;
}

const outPath = path.join(ROOT, "data/transit-index.json");
fs.writeFileSync(outPath, JSON.stringify(index));
const bytes = fs.statSync(outPath).size;
const totalEntries = Object.values(index).reduce((n, v) => n + v.length, 0);
console.log(
  `Wrote ${Object.keys(index).length} routing keys with ${totalEntries} stop entries to ${outPath} (${(bytes / 1024 / 1024).toFixed(2)} MB)`,
);
