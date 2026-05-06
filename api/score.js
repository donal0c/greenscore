// GreenScore scoring endpoint as a Vercel serverless function.
//
// Ported from netlify/functions/score.mjs — identical scoring logic.
// Static data is loaded synchronously from netlify/data/ (bundled by Vercel
// automatically because the path is referenced at module init). Runtime-only
// data — walkability (Overpass) and flood zones (OPW CFRAM) — is fetched on
// demand with graceful fallback when the upstream API is unavailable.

import fs from "node:fs";
import path from "node:path";


const WEIGHTS = {
  walkability: 0.2,
  transport: 0.2,
  housing: 0.2,
  flood: 0.15,
  air: 0.1,
  deprivation: 0.15,
};

const EIRCODE_PATTERN = /^[A-Z0-9]{3}\s?[A-Z0-9]{4}$/;
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "GreenScore/3.0 (greenscore.ie)";
const CFRAM_URL = "https://gis.epa.ie/geoserver/EPA/wfs";
const OVERPASS_ENDPOINTS = [
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

// Inline WGS84 -> Irish Grid (ITM/TM75) conversion
function wgs84ToIrishGrid(lng, lat) {
  const a = 6377340.189, b = 6356034.447;
  const e2 = (a*a - b*b)/(a*a);
  const n0 = 250000, e0 = 200000, f0 = 1.000035;
  const phi0 = 53.5 * Math.PI/180, lam0 = -8.0 * Math.PI/180;
  const phi = lat * Math.PI/180, lam = lng * Math.PI/180;
  const n = (a - b)/(a + b);
  const nu = a * f0 * Math.pow(1 - e2 * Math.sin(phi)**2, -0.5);
  const rho = a * f0 * (1 - e2) * Math.pow(1 - e2 * Math.sin(phi)**2, -1.5);
  const eta2 = nu/rho - 1;
  const M = b * f0 * ((1 + n + 5/4*n**2 + 5/4*n**3) * (phi - phi0)
    - (3*n + 3*n**2 + 21/8*n**3) * Math.sin(phi - phi0) * Math.cos(phi + phi0)
    + (15/8*n**2 + 15/8*n**3) * Math.sin(2*(phi - phi0)) * Math.cos(2*(phi + phi0))
    - 35/24*n**3 * Math.sin(3*(phi - phi0)) * Math.cos(3*(phi + phi0)));
  const I = M + n0;
  const II = nu/2 * Math.sin(phi) * Math.cos(phi);
  const III = nu/24 * Math.sin(phi) * Math.cos(phi)**3 * (5 - Math.tan(phi)**2 + 9*eta2);
  const IIIA = nu/720 * Math.sin(phi) * Math.cos(phi)**5 * (61 - 58*Math.tan(phi)**2 + Math.tan(phi)**4);
  const IV = nu * Math.cos(phi);
  const V = nu/6 * Math.cos(phi)**3 * (nu/rho - Math.tan(phi)**2);
  const VI = nu/120 * Math.cos(phi)**5 * (5 - 18*Math.tan(phi)**2 + Math.tan(phi)**4 + 14*eta2 - 58*Math.tan(phi)**2*eta2);
  const dl = lam - lam0;
  const N = I + II*dl**2 + III*dl**4 + IIIA*dl**6;
  const E = e0 + IV*dl + V*dl**3 + VI*dl**5;
  return [E, N];
}

const DATA_ROOT = resolveDataRoot();
const walkabilityCache = new Map();
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Module-scope data cache — loaded once per cold start.
let DATA = null;

async function ensureData(baseUrl) {
  if (DATA) return DATA;
  try {
    const [transit, centroids, edCentroids, epa, pobal, saps, eircodeTsv] = await Promise.all([
      fetch(baseUrl + "/data/transit-lookup.json").then(r => r.json()),
      fetch(baseUrl + "/data/small-area-centroids.json").then(r => r.json()),
      fetch(baseUrl + "/data/ed-centroids.json").then(r => r.json()),
      fetch(baseUrl + "/data/epa-stations.json").then(r => r.json()),
      fetch(baseUrl + "/data/pobal-deprivation.json").then(r => r.json()),
      fetch(baseUrl + "/data/saps-housing.json").then(r => r.json()),
      fetch(baseUrl + "/data/eircode-routing-keys.tsv").then(r => r.text()),
    ]);
    DATA = { transit, centroids, edCentroids, epa, pobal, saps, eircodeTsv };
    console.log("Data loaded from static assets");
    return DATA;
  } catch(e) {
    console.error("Failed to load data:", e.message);
    return null;
  }
}

function resolveDataRoot() {
  const candidates = [
    path.resolve(process.cwd(), "netlify/data"),
    path.resolve(process.cwd(), "data"),
    path.resolve(process.cwd(), "../netlify/data"),
    path.resolve(process.cwd(), "../data"),
    path.resolve("/var/task/netlify/data"),
    path.resolve("/var/task/data"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(DATA_ROOT, file), "utf8"));
}

function loadData() {
  const transitLookup = readJson("transit-lookup.json");
  const epaStations = readJson("epa-stations.json");
  const smallAreaCentroids = readJson("small-area-centroids.json");
  const edCentroids = readJson("ed-centroids.json");
  const sapsHousing = readJson("saps-housing.json");
  const pobalDeprivation = readJson("pobal-deprivation.json");
  const routingKeys = parseRoutingKeys(
    fs.readFileSync(path.join(DATA_ROOT, "eircode-routing-keys.tsv"), "utf8"),
  );

  return {
    transitCells: transitLookup.cells,
    transitCellSize: transitLookup.cellSize,
    epaStations,
    smallAreaCentroids,
    edCentroids,
    routingKeys,
    sapsByGuid: new Map(sapsHousing.map((row) => [row.smallAreaId, row])),
    pobalByEdId: new Map(pobalDeprivation.map((row) => [row.edId, row])),
  };
}

function parseRoutingKeys(tsv) {
  const map = new Map();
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
      record = {
        key: fields[1],
        town: fields[2] ?? "",
        county: fields[3] ?? "",
        lat: latLng.lat,
        lng: latLng.lng,
      };
    } else if (/^[A-Z0-9]{3}$/.test(fields[0] ?? "") && fields.length >= 5) {
      record = {
        key: fields[0],
        town: fields[1] ?? "",
        county: fields[2] ?? "",
        lat: Number(fields[3]),
        lng: Number(fields[4]),
      };
    }
    if (record) {
      map.set(record.key.toUpperCase(), record);
    }
  }
  return map;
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

function toIrishGrid(lat, lng) {
  const [easting, northing] = wgs84ToIrishGrid(lng, lat);
  return { easting, northing };
}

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

function extractRoutingKey(input) {
  const compact = input.trim().toUpperCase().replace(/\s+/g, "");
  return EIRCODE_PATTERN.test(compact) ? compact.slice(0, 3) : "";
}

async function geocodeAddress(input) {
  const normalized = input.trim();
  if (!normalized) {
    throw new GeocodingError();
  }

  const routingKey = extractRoutingKey(normalized);
  const direct = await searchNominatim(normalized);
  if (direct) {
    return {
      coordinates: direct.coordinates,
      routingKey,
      resolvedAddress: direct.resolvedAddress,
      source: "nominatim",
    };
  }

  if (routingKey) {
    const record = DATA.routingKeys.get(routingKey.toUpperCase());
    if (!record) {
      throw new GeocodingError();
    }
    return {
      coordinates: { lat: record.lat, lng: record.lng },
      routingKey,
      resolvedAddress: record.town,
      source: "routing-key-fallback",
    };
  }

  throw new GeocodingError();
}

async function searchNominatim(query) {
  const params = new URLSearchParams({
    q: query,
    countrycodes: "ie",
    format: "json",
    limit: "1",
    addressdetails: "0",
  });
  try {
    const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const match = payload[0];
    if (!match) return null;
    return {
      coordinates: { lat: Number(match.lat), lng: Number(match.lon) },
      resolvedAddress: match.display_name ?? query,
    };
  } catch {
    return null;
  }
}

class GeocodingError extends Error {
  constructor(message = "Address could not be geocoded") {
    super(message);
    this.name = "GeocodingError";
  }
}

function findStopsNearby(lat, lng, radiusKm) {
  const cellSize = DATA.transitCellSize;
  const latIdx = Math.floor(lat / cellSize);
  const lngIdx = Math.floor(lng / cellSize);
  const out = [];
  for (let dLat = -1; dLat <= 1; dLat += 1) {
    for (let dLng = -1; dLng <= 1; dLng += 1) {
      const key = `${latIdx + dLat}_${lngIdx + dLng}`;
      const bucket = DATA.transitCells[key];
      if (!bucket) continue;
      for (const stop of bucket) {
        const d = haversineKm({ lat, lng }, { lat: stop.lat, lng: stop.lng });
        if (d <= radiusKm) {
          out.push({ ...stop, distanceKm: d });
        }
      }
    }
  }
  out.sort((a, b) => a.distanceKm - b.distanceKm);
  return out;
}

function findNearestCentroid(lat, lng, centroids) {
  let best = null;
  let bestDist = Infinity;
  for (const c of centroids) {
    const d = haversineKm({ lat, lng }, { lat: c.lat, lng: c.lng });
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best ? { ...best, distanceKm: bestDist } : null;
}

function findSapsForPoint(lat, lng) {
  const nearest = findNearestCentroid(lat, lng, DATA.smallAreaCentroids);
  if (!nearest) return null;
  return DATA.sapsByGuid.get(nearest.id) ?? null;
}

function findPobalForPoint(lat, lng) {
  const nearest = findNearestCentroid(lat, lng, DATA.edCentroids);
  if (!nearest) return null;
  return DATA.pobalByEdId.get(nearest.id) ?? null;
}

function findNearestEpaStation(lat, lng) {
  let best = null;
  for (const station of DATA.epaStations) {
    const d = haversineKm({ lat, lng }, { lat: station.lat, lng: station.lng });
    if (!best || d < best.distanceKm) {
      best = { ...station, distanceKm: d };
    }
  }
  return best;
}

async function fetchWalkability(lat, lng, routingKey) {
  const cacheKey = routingKey || `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = walkabilityCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { pois: cached.pois, error: null, fromCache: true };
  }

  const body = new URLSearchParams({ data: buildOverpassQuery(lat, lng) });

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) continue;
      const payload = await response.json();
      if (!Array.isArray(payload.elements)) continue;
      const pois = payload.elements
        .map((el) => {
          const poiLat = el.lat ?? el.center?.lat;
          const poiLon = el.lon ?? el.center?.lon;
          if (poiLat == null || poiLon == null) return null;
          return { id: el.id, lat: poiLat, lon: poiLon, tags: el.tags ?? {} };
        })
        .filter((x) => x !== null);
      walkabilityCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        pois,
      });
      return { pois, error: null, fromCache: false };
    } catch {
      continue;
    }
  }
  return { pois: [], error: "all overpass endpoints failed", fromCache: false };
}

function buildOverpassQuery(lat, lng) {
  return `[out:json][timeout:25];
(
  node["shop"="supermarket"](around:1000,${lat},${lng});
  way["shop"="supermarket"](around:1000,${lat},${lng});
  node["amenity"="pharmacy"](around:1000,${lat},${lng});
  node["amenity"="doctors"](around:1000,${lat},${lng});
  node["amenity"="school"](around:1000,${lat},${lng});
  node["leisure"="park"](around:1000,${lat},${lng});
  way["leisure"="park"](around:1000,${lat},${lng});
  relation["leisure"="park"](around:1000,${lat},${lng});
  node["amenity"="cafe"](around:1000,${lat},${lng});
  node["amenity"="restaurant"](around:1000,${lat},${lng});
);
out center;`;
}

async function fetchFloodZones(easting, northing) {
  try {
    const [fluvialCount, coastalCount] = await Promise.all([
      queryCframLayer("EPA:CFRAM_FluvialFloodZone_A", easting, northing),
      queryCframLayer("EPA:CFRAM_CoastalFloodZone_A", easting, northing),
    ]);
    return { fluvialCount, coastalCount };
  } catch {
    return { fluvialCount: -1, coastalCount: -1 };
  }
}

async function queryCframLayer(layer, easting, northing) {
  const params = new URLSearchParams({
    SERVICE: "WFS",
    VERSION: "2.0.0",
    REQUEST: "GetFeature",
    TYPENAMES: layer,
    BBOX: `${easting - 500},${northing - 500},${easting + 500},${northing + 500},urn:ogc:def:crs:EPSG::29902`,
    OUTPUTFORMAT: "application/json",
  });
  const response = await fetch(`${CFRAM_URL}?${params.toString()}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("CFRAM query failed");
  const payload = await response.json();
  return Array.isArray(payload.features) ? payload.features.length : 0;
}

function scoreWalkability(pois, error) {
  if (error) {
    return { score: 50, fallback: true, detail: "Walkability data unavailable" };
  }
  const categories = new Set();
  for (const poi of pois) {
    if (poi.tags.shop === "supermarket") categories.add("supermarket");
    if (poi.tags.amenity === "pharmacy") categories.add("pharmacy");
    if (poi.tags.amenity === "doctors") categories.add("doctors");
    if (poi.tags.amenity === "school") categories.add("school");
    if (poi.tags.leisure === "park") categories.add("park");
    if (poi.tags.amenity === "cafe") categories.add("cafe");
    if (poi.tags.amenity === "restaurant") categories.add("restaurant");
  }
  const table = [0, 10, 25, 40, 55, 70, 85, 100];
  const count = categories.size;
  const score = table[count] ?? 0;
  const detail =
    count === 0
      ? "No amenities found within 1km"
      : `${count} of 7 amenity categories found within 1km`;
  return { score, fallback: false, detail };
}

function scoreTransport(stops) {
  const routes = new Set();
  let hasRail = false;
  for (const stop of stops) {
    for (const id of stop.routeIds) routes.add(id);
    if (stop.routeTypes.some((t) => t === 0 || t === 1 || t === 2)) hasRail = true;
  }
  let base = 0;
  if (routes.size >= 10) base = 100;
  else if (routes.size >= 5) base = 70;
  else if (routes.size >= 2) base = 40;
  else if (routes.size === 1) base = 20;
  const score = Math.min(100, base + (hasRail ? 20 : 0));
  const detail =
    routes.size === 0
      ? "No public transport routes within 1km"
      : `${routes.size} routes within 1km${hasRail ? " including rail/tram" : ""}`;
  return { score, fallback: false, detail };
}

function scoreHousing(saps) {
  if (!saps) {
    return { score: 50, fallback: true, detail: "Housing data unavailable" };
  }
  if (saps.total === 0) {
    return { score: 50, fallback: true, detail: "Total dwellings is zero" };
  }
  const post2001 = saps.y2001to2010 + saps.y2011to2015 + saps.y2016plus;
  const pre1960 = saps.pre1919 + saps.y1919to1945 + saps.y1946to1960;
  const pctPost = post2001 / saps.total;
  const pctPre = pre1960 / saps.total;
  const raw = pctPost * 240 - pctPre * 90;
  const score = Math.round(Math.max(0, Math.min(100, raw)));
  return {
    score,
    fallback: false,
    detail: `${Math.round(pctPost * 100)}% built since 2001, ${Math.round(
      pctPre * 100,
    )}% built before 1960`,
  };
}

function scoreFlood(counts) {
  if (counts.fluvialCount === -1 || counts.coastalCount === -1) {
    return { score: 70, fallback: true, detail: "Flood data unavailable" };
  }
  const hasFluvial = counts.fluvialCount > 0;
  const hasCoastal = counts.coastalCount > 0;
  if (!hasFluvial && !hasCoastal) {
    return {
      score: 100,
      fallback: false,
      detail: "Not in a CFRAM-modelled flood zone",
    };
  }
  if (hasFluvial && hasCoastal) {
    return {
      score: 20,
      fallback: false,
      detail: `${counts.fluvialCount} fluvial + ${counts.coastalCount} coastal flood zones within 500m`,
    };
  }
  if (hasFluvial) {
    return {
      score: 40,
      fallback: false,
      detail: `${counts.fluvialCount} fluvial flood zones within 500m`,
    };
  }
  return {
    score: 60,
    fallback: false,
    detail: `${counts.coastalCount} coastal flood zones within 500m`,
  };
}

function scoreAir(station) {
  if (!station) {
    return { score: 75, fallback: true, detail: "Air quality data unavailable" };
  }
  let score = 90;
  if (station.distanceKm < 5) {
    if (station.stationType === "Urban") score = 55;
    else if (station.stationType === "Suburban") score = 75;
    else score = 90;
  } else if (station.distanceKm < 15) {
    score = 80;
  }
  return {
    score,
    fallback: false,
    detail: `${station.stationType} monitoring station ${station.distanceKm.toFixed(1)}km away`,
  };
}

function scoreDeprivation(pobal) {
  if (!pobal) {
    return { score: 50, fallback: true, detail: "Deprivation data unavailable" };
  }
  const score = Math.round(
    Math.max(0, Math.min(100, ((pobal.deprivationScore + 50) / 90) * 100)),
  );
  return {
    score,
    fallback: false,
    detail: `${pobal.label} (${pobal.deprivationScore})`,
  };
}

function assignGrade(score) {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 70) return "B";
  if (score >= 60) return "C";
  if (score >= 50) return "D";
  return "F";
}

function toLabel(key) {
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function resolveFactor(producer, fallback) {
  try {
    return producer();
  } catch {
    return fallback;
  }
}

async function computeGreenScore(address) {
  const geocoded = await geocodeAddress(address);
  const { lat, lng } = geocoded.coordinates;
  const { easting, northing } = toIrishGrid(lat, lng);

  const walkabilityPromise = fetchWalkability(lat, lng, geocoded.routingKey).catch(
    () => ({ pois: [], error: "all overpass endpoints failed", fromCache: false }),
  );
  const floodPromise = fetchFloodZones(easting, northing).catch(() => ({
    fluvialCount: -1,
    coastalCount: -1,
  }));

  const walkResult = await walkabilityPromise;
  const walkability = scoreWalkability(walkResult.pois, walkResult.error);

  const transport = resolveFactor(
    () => scoreTransport(findStopsNearby(lat, lng, 1.0)),
    { score: 30, fallback: true, detail: "Transport data unavailable" },
  );

  const housing = resolveFactor(
    () => scoreHousing(findSapsForPoint(lat, lng)),
    { score: 50, fallback: true, detail: "Housing data unavailable" },
  );

  const flood = scoreFlood(await floodPromise);

  const air = resolveFactor(
    () => scoreAir(findNearestEpaStation(lat, lng)),
    { score: 75, fallback: true, detail: "Air quality data unavailable" },
  );

  const deprivation = resolveFactor(
    () => scoreDeprivation(findPobalForPoint(lat, lng)),
    { score: 50, fallback: true, detail: "Deprivation data unavailable" },
  );

  const factors = { walkability, transport, housing, flood, air, deprivation };
  const total = Math.round(
    factors.walkability.score * WEIGHTS.walkability +
      factors.transport.score * WEIGHTS.transport +
      factors.housing.score * WEIGHTS.housing +
      factors.flood.score * WEIGHTS.flood +
      factors.air.score * WEIGHTS.air +
      factors.deprivation.score * WEIGHTS.deprivation,
  );

  const degradationReasons = Object.entries(factors)
    .filter(([, f]) => f.fallback)
    .map(([k]) => `${toLabel(k)} data unavailable`);

  return {
    address,
    resolvedAddress: geocoded.resolvedAddress,
    geocodingSource: geocoded.source,
    coordinates: geocoded.coordinates,
    routingKey: geocoded.routingKey,
    total,
    grade: assignGrade(total),
    degraded: degradationReasons.length > 0,
    degradationReasons,
    factors,
    computedAt: new Date().toISOString(),
  };
}

function extractAddressFromRequest(req) {
  const query = req.query || {};
  const direct = query.eircode || query.address || query.q;
  if (typeof direct === "string" && direct.trim()) {
    return direct;
  }
  if (Array.isArray(direct) && direct.length > 0) {
    return String(direct[0]);
  }
  return "";
}

function applyCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-cache");
}

export default async function handler(req, res) {
  applyCors(res);

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  const address = extractAddressFromRequest(req).trim();

  if (!address) {
    res.status(400).json({ error: "Address could not be geocoded", address: "" });
    return;
  }

  try {
    const result = await computeGreenScore(address);
    res.status(200).json(result);
  } catch (error) {
    if (error instanceof GeocodingError) {
      res.status(400).json({ error: "Address could not be geocoded", address });
      return;
    }
    console.error("GreenScore internal error:", error);
    res.status(500).json({ error: "Internal error" });
  }
}
