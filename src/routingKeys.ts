import fs from "node:fs";
import path from "node:path";

import type { RoutingKey } from "./types.js";

const ROUTING_KEYS_PATH = path.resolve(
  process.cwd(),
  "data/eircode-routing-keys.tsv",
);

let cachedRoutingKeys: Map<string, RoutingKey> | null = null;

export function loadRoutingKeys(): Map<string, RoutingKey> {
  if (cachedRoutingKeys) {
    return cachedRoutingKeys;
  }

  const content = fs.readFileSync(ROUTING_KEYS_PATH, "utf8");
  const routingKeys = new Map<string, RoutingKey>();

  for (const line of content.split(/\r?\n/)) {
    const parsed = parseRoutingKeyLine(line);
    if (!parsed) {
      continue;
    }

    routingKeys.set(parsed.key, parsed);
  }

  cachedRoutingKeys = routingKeys;
  return routingKeys;
}

export function getRoutingKey(key: string): RoutingKey | null {
  return loadRoutingKeys().get(key.toUpperCase()) ?? null;
}

function parseRoutingKeyLine(line: string): RoutingKey | null {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }

  const fields = trimmed.split("\t");

  if (fields[0]?.toLowerCase() === "key" || fields[1]?.toLowerCase() === "key") {
    return null;
  }

  if (fields[0] === "IE" && /^[A-Z0-9]{3}$/.test(fields[1] ?? "")) {
    const latLng = extractLatLng(fields.slice(2));
    if (!latLng) {
      return null;
    }

    return {
      key: fields[1],
      town: fields[2] ?? "",
      county: fields[3] ?? "",
      lat: latLng.lat,
      lng: latLng.lng,
    };
  }

  if (/^[A-Z0-9]{3}$/.test(fields[0] ?? "") && fields.length >= 5) {
    return {
      key: fields[0],
      town: fields[1] ?? "",
      county: fields[2] ?? "",
      lat: Number(fields[3]),
      lng: Number(fields[4]),
    };
  }

  return null;
}

function extractLatLng(fields: string[]): { lat: number; lng: number } | null {
  for (let index = 0; index < fields.length - 1; index += 1) {
    const rawLat = fields[index]?.trim();
    const rawLng = fields[index + 1]?.trim();

    if (!rawLat || !rawLng) {
      continue;
    }

    const lat = Number(rawLat);
    const lng = Number(rawLng);

    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }

  return null;
}
