import { getRoutingKey } from "./routingKeys.js";
import type { GeocodingResult, RoutingKey } from "./types.js";

const EIRCODE_PATTERN = /^[A-Z0-9]{3}\s?[A-Z0-9]{4}$/;
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "GreenScore/3.0 (greenscore.ie)";

export class GeocodingError extends Error {
  constructor(message = "Address could not be geocoded") {
    super(message);
    this.name = "GeocodingError";
  }
}

export async function geocodeAddress(input: string): Promise<GeocodingResult> {
  const normalizedInput = input.trim();
  if (!normalizedInput) {
    throw new GeocodingError();
  }

  const compact = normalizedInput.toUpperCase().replace(/\s+/g, "");
  const routingKey = extractRoutingKey(normalizedInput);

  const directMatch = await searchNominatim(normalizedInput);
  if (directMatch) {
    return {
      coordinates: directMatch.coordinates,
      routingKey,
      resolvedAddress: directMatch.resolvedAddress,
      source: "nominatim",
    };
  }

  if (routingKey) {
    const routingKeyRecord = getRoutingKey(routingKey);
    if (!routingKeyRecord) {
      throw new GeocodingError();
    }

    const areaQuery = buildAreaQuery(routingKeyRecord);
    const areaMatch = await searchNominatim(areaQuery);
    if (areaMatch) {
      return {
        coordinates: areaMatch.coordinates,
        routingKey,
        resolvedAddress: areaMatch.resolvedAddress,
        source: "nominatim",
      };
    }

    return {
      coordinates: {
        lat: routingKeyRecord.lat,
        lng: routingKeyRecord.lng,
      },
      routingKey,
      resolvedAddress: routingKeyRecord.town,
      source: "routing-key-fallback",
    };
  }

  if (EIRCODE_PATTERN.test(compact)) {
    throw new GeocodingError();
  }

  throw new GeocodingError();
}

export function extractRoutingKey(input: string): string {
  const compact = input.trim().toUpperCase().replace(/\s+/g, "");
  return EIRCODE_PATTERN.test(compact) ? compact.slice(0, 3) : "";
}

async function searchNominatim(
  query: string,
): Promise<
  | {
      coordinates: { lat: number; lng: number };
      resolvedAddress: string;
    }
  | null
> {
  const params = new URLSearchParams({
    q: query,
    countrycodes: "ie",
    format: "json",
    limit: "1",
    addressdetails: "0",
  });

  const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new GeocodingError();
  }

  const payload = (await response.json()) as Array<{
    lat: string;
    lon: string;
    display_name?: string;
  }>;

  const match = payload[0];
  if (!match) {
    return null;
  }

  return {
    coordinates: {
      lat: Number(match.lat),
      lng: Number(match.lon),
    },
    resolvedAddress: match.display_name ?? query,
  };
}

function buildAreaQuery(routingKey: RoutingKey): string {
  const parts = [routingKey.town, routingKey.county, "Ireland"]
    .map((value) => value.trim())
    .filter(Boolean);

  return parts.join(", ");
}
