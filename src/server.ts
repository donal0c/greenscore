import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";

import { Hono } from "hono";

import * as gtfsIndex from "./data/gtfsIndex.js";
import * as pobalIndex from "./data/pobalIndex.js";
import * as sapsIndex from "./data/sapsIndex.js";
import { loadEpaStations } from "./fetchers/epa.js";
import { GeocodingError } from "./geocoding.js";
import { computeGreenScore } from "./scoring/index.js";

const app = new Hono();
const startedAt = Date.now();
const publicIndexPath = path.resolve(process.cwd(), "public/index.html");

app.get("/api/score/:address", async (c) => {
  const address = decodeURIComponent(c.req.param("address"));

  try {
    const result = await computeGreenScore(address);
    return c.json(result, 200, {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
    });
  } catch (error) {
    if (error instanceof GeocodingError) {
      return c.json(
        { error: "Address could not be geocoded", address },
        400,
        {
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "no-cache",
          "Content-Type": "application/json",
        },
      );
    }

    console.error("Internal error:", error);
    return c.json(
      { error: "Internal error" },
      500,
      {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-cache",
        "Content-Type": "application/json",
      },
    );
  }
});

app.get("/api/score", (c) =>
  c.json(
    { error: "Address could not be geocoded", address: "" },
    400,
    {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
    },
  ),
);

app.get("/health", (c) =>
  c.json(
    {
      status: "ok",
      uptime: Math.floor((Date.now() - startedAt) / 1000),
    },
    200,
    {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
    },
  ),
);

app.get("/", async (c) => {
  const html = await fs.readFile(publicIndexPath, "utf8");
  return c.html(html);
});

app.get("/favicon.ico", (c) => c.body(null, 204));

async function bootstrap(): Promise<void> {
  const bootStart = Date.now();
  const epaStations = loadEpaStations();

  await gtfsIndex.load();
  await sapsIndex.load();
  await pobalIndex.load();

  console.log(
    [
      "GreenScore startup complete",
      `EPA stations: ${epaStations.length.toLocaleString()}`,
      `GTFS stops: ${gtfsIndex.getLoadedStopCount().toLocaleString()}`,
      `SAPS areas: ${sapsIndex.getLoadedSapsCount().toLocaleString()}`,
      `Pobal EDs: ${pobalIndex.getLoadedPobalCount().toLocaleString()}`,
      `Startup ms: ${Date.now() - bootStart}`,
    ].join(" | "),
  );
}

async function start(): Promise<void> {
  await bootstrap();

  const port = Number(process.env.PORT ?? "3000");
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers as HeadersInit,
    });
    const response = await app.fetch(request);

    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    const buffer = Buffer.from(await response.arrayBuffer());
    res.end(buffer);
  });

  server.listen(port, () => {
    console.log(`GreenScore listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
