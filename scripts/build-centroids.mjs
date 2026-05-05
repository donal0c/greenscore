#!/usr/bin/env node
// Pre-compute polygon centroids from large GeoJSONs so the Netlify Function
// can do a nearest-centroid lookup against a small bundled file. Run once
// locally (not during Netlify build) — writes output into data/.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);

function centroidOfRing(ring) {
  let sumLng = 0;
  let sumLat = 0;
  let count = 0;
  for (const [lng, lat] of ring) {
    sumLng += lng;
    sumLat += lat;
    count += 1;
  }
  return { lat: sumLat / count, lng: sumLng / count };
}

function centroidOfFeature(feature) {
  const { geometry } = feature;
  if (!geometry) return null;
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let bestRing = null;
  let bestCount = 0;
  for (const polygon of polygons) {
    const ring = polygon[0];
    if (ring && ring.length > bestCount) {
      bestRing = ring;
      bestCount = ring.length;
    }
  }
  if (!bestRing) return null;
  return centroidOfRing(bestRing);
}

function process(inputPath, outputPath, idKey, nameKey) {
  console.log(`Reading ${inputPath} ...`);
  const raw = fs.readFileSync(inputPath, "utf8");
  const gj = JSON.parse(raw);
  const out = [];
  for (const feature of gj.features) {
    const c = centroidOfFeature(feature);
    if (!c) continue;
    const id = String(feature.properties?.[idKey] ?? "");
    if (!id) continue;
    const record = { id, lat: c.lat, lng: c.lng };
    if (nameKey && feature.properties?.[nameKey]) {
      record.name = String(feature.properties[nameKey]);
    }
    out.push(record);
  }
  fs.writeFileSync(outputPath, JSON.stringify(out));
  const bytes = fs.statSync(outputPath).size;
  console.log(`Wrote ${out.length} centroids to ${outputPath} (${bytes} bytes)`);
}

process(
  path.join(ROOT, "data/small-areas.geojson"),
  path.join(ROOT, "data/small-area-centroids.json"),
  "GUID",
  "ED_ENGLISH",
);

process(
  path.join(ROOT, "data/electoral-divisions.geojson"),
  path.join(ROOT, "data/ed-centroids.json"),
  "ED_ID_STR",
  "ED_ENGLISH",
);
