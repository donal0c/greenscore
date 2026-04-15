import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { fileURLToPath } from "node:url";

import { wgs84ToIrishGrid } from "./coordinates.js";
import {
  fetchAirQuality,
  fetchBer,
  fetchFloodRisk,
  fetchTransport,
  fetchWalkability,
  geocodeAddress,
} from "./fetchers.js";
import { computeScore } from "./scoring.js";
import type { FetcherResult } from "./types.js";

const INDEX_PATH = fileURLToPath(new URL("../public/index.html", import.meta.url));

type RateLimitEntry = { count: number; resetAt: number };

const rateLimitStore = new Map<string, RateLimitEntry>();

function withinRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitStore.get(ip) ?? { count: 0, resetAt: now + 1_000 };

  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + 1_000;
  }

  entry.count += 1;
  rateLimitStore.set(ip, entry);
  return entry.count <= 10;
}

export function __resetRateLimitStore(): void {
  rateLimitStore.clear();
}

function fromSettled<T>(result: PromiseSettledResult<FetcherResult<T>>): FetcherResult<T> {
  if (result.status === "fulfilled") {
    return result.value;
  }

  return {
    data: null,
    error: result.reason instanceof Error ? result.reason.message : "request failed",
    mock: process.env.MOCK_MODE === "true",
  };
}

if (process.env.MOCK_MODE !== "true" && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.warn("WARNING: GOOGLE_APPLICATION_CREDENTIALS not set. Gemini calls will fail in real mode.");
  console.warn("Set MOCK_MODE=true to use fixtures.");
}

export const app = new Hono();

app.get("/", async (c) => {
  const html = await readFile(INDEX_PATH, "utf8");
  return c.html(html);
});

app.get("/favicon.ico", (c) => c.body(null, 204));

app.get("/api/score/:address", async (c) => {
  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!withinRateLimit(ip)) {
    return c.json({ error: "too many requests" }, 429);
  }

  const rawAddress = c.req.param("address");
  const address = decodeURIComponent(rawAddress).trim();

  if (!address) {
    return c.json({ error: "address required" }, 400);
  }

  if (address.length > 500) {
    return c.json({ error: "address too long" }, 400);
  }

  const start = Date.now();
  const geo = await geocodeAddress(address);
  if (!geo.data) {
    return c.json({ error: geo.error ?? "address not found" }, 400);
  }

  const { lat, lon, displayName, county } = geo.data;
  const { easting, northing } = wgs84ToIrishGrid(lat, lon);

  const [flood, walkability, transport, ber, airQuality] = await Promise.allSettled([
    fetchFloodRisk(easting, northing),
    fetchWalkability(address),
    fetchTransport(address),
    fetchBer(county),
    fetchAirQuality(easting, northing),
  ]);

  const result = computeScore({
    address,
    displayName,
    durationMs: Date.now() - start,
    mock:
      geo.mock ||
      [flood, walkability, transport, ber, airQuality].some(
        (entry) => entry.status === "fulfilled" && entry.value.mock,
      ),
    flood: fromSettled(flood),
    walkability: fromSettled(walkability),
    transport: fromSettled(transport),
    ber: fromSettled(ber),
    airQuality: fromSettled(airQuality),
  });

  return c.json(result);
});

const isMain = process.argv[1] === fileURLToPath(import.meta.url);

if (isMain) {
  const port = Number(process.env.PORT ?? "3333");
  serve({ fetch: app.fetch, port });
  console.log(`GreenScore listening on http://localhost:${port}`);
}
