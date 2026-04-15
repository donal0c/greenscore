import type { OverpassPoi, OverpassResult } from "../types.js";

const OVERPASS_ENDPOINTS = [
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const cache = new Map<
  string,
  {
    expiresAt: number;
    pois: OverpassPoi[];
  }
>();

export async function fetchWalkability(
  lat: number,
  lng: number,
  routingKey: string,
): Promise<OverpassResult> {
  const cached = cache.get(routingKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { pois: cached.pois, error: null, fromCache: true };
  }

  const body = new URLSearchParams({ data: buildQuery(lat, lng) });

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        continue;
      }

      const payload = (await response.json()) as {
        elements?: Array<{
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat?: number; lon?: number };
          tags?: {
            name?: string;
            amenity?: string;
            shop?: string;
            leisure?: string;
          };
        }>;
      };

      if (!Array.isArray(payload.elements)) {
        continue;
      }

      const pois = payload.elements
        .map((element) => {
          const poiLat = element.lat ?? element.center?.lat;
          const poiLon = element.lon ?? element.center?.lon;

          if (poiLat == null || poiLon == null) {
            return null;
          }

          return {
            id: element.id,
            lat: poiLat,
            lon: poiLon,
            tags: element.tags ?? {},
          } satisfies OverpassPoi;
        })
        .filter((poi): poi is OverpassPoi => poi !== null);

      cache.set(routingKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        pois,
      });

      return { pois, error: null, fromCache: false };
    } catch {
      continue;
    }
  }

  return {
    pois: [],
    error: "all overpass endpoints failed",
    fromCache: false,
  };
}

export function resetWalkabilityCache(): void {
  cache.clear();
}

function buildQuery(lat: number, lng: number): string {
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
