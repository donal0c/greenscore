import path from "node:path";

import type { EpaStation } from "../src/types.js";
import { dataDir, downloadText, toNumber, writeJson } from "./_common.js";

const LEGACY_URL =
  "https://apisidemap.epa.ie/arcgis/rest/services/monitoring/Monitoring_sites/FeatureServer/0/query?where=MonitoringType='AirQuality'&outFields=*&f=json";
const STATIONS_PAGE_URL = "https://airquality.ie/stations";
const MONITORS_URL = "https://airquality.ie/assets/php/get-monitors.php";
const OUTPUT_PATH = path.join(dataDir, "epa-stations.json");

interface LegacyEpaResponse {
  features?: Array<{
    attributes?: Record<string, unknown>;
    geometry?: { x?: number; y?: number };
  }>;
}

interface AirQualityMonitor {
  code: string;
  location: string;
  latitude: string;
  longitude: string;
}

async function main(): Promise<void> {
  let stations = await tryLegacyEndpoint();

  if (stations.length < 50) {
    console.warn(
      "Legacy EPA endpoint unavailable or incomplete; falling back to airquality.ie monitor feed.",
    );
    stations = await fetchFromAirQualitySite();
  }

  if (stations.length < 50) {
    throw new Error(`Expected at least 50 EPA stations, received ${stations.length}`);
  }

  await writeJson(OUTPUT_PATH, stations);
  console.log(`EPA build complete: ${stations.length.toLocaleString()} stations written to ${OUTPUT_PATH}`);
}

async function tryLegacyEndpoint(): Promise<EpaStation[]> {
  try {
    const raw = await downloadText(LEGACY_URL);
    const payload = JSON.parse(raw) as LegacyEpaResponse;
    const features = payload.features ?? [];

    return features
      .map((feature) => {
        const attrs = feature.attributes ?? {};
        const geometry = feature.geometry ?? {};
        const stationId = String(attrs.StationID ?? "").trim();
        const name = String(attrs.StationName ?? "").trim();
        const stationType = String(attrs.SiteType ?? "").trim();
        const lng = toNumber(geometry.x);
        const lat = toNumber(geometry.y);

        if (!stationId || !name || !lat || !lng) {
          return null;
        }

        return { stationId, name, lat, lng, stationType };
      })
      .filter((station): station is EpaStation => station !== null);
  } catch {
    return [];
  }
}

async function fetchFromAirQualitySite(): Promise<EpaStation[]> {
  const stationsPage = await downloadText(STATIONS_PAGE_URL);
  const descriptions = extractDescriptions(stationsPage);

  const monitorsRaw = await downloadText(MONITORS_URL, {
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      Referer: STATIONS_PAGE_URL,
    },
  });
  const monitors = JSON.parse(monitorsRaw) as AirQualityMonitor[];

  return monitors
    .map((monitor) => {
      const description = descriptions[monitor.code] ?? "";
      const name = monitor.location.trim();
      const lat = toNumber(monitor.latitude);
      const lng = toNumber(monitor.longitude);

      if (!monitor.code || !name || !lat || !lng) {
        return null;
      }

      return {
        stationId: monitor.code,
        name,
        lat,
        lng,
        stationType: inferStationType(name, description),
      };
    })
    .filter((station): station is EpaStation => station !== null);
}

function extractDescriptions(html: string): Record<string, string> {
  const match = html.match(/var config = (\{.*?\});/s);
  if (!match) {
    return {};
  }

  try {
    const parsed = JSON.parse(match[1]) as { descriptions?: Record<string, string> };
    return parsed.descriptions ?? {};
  } catch {
    return {};
  }
}

function inferStationType(name: string, description: string): string {
  const plain = stripHtml(`${name} ${description}`).toLowerCase();

  if (
    /\brural\b|little traffic|west coast|forest|forested|emep|mace head|carnsore point|malin head|drinking water treatment works|waste water treatment plant/.test(
      plain,
    )
  ) {
    return "Rural";
  }

  if (
    /\bsuburban\b|\bsuburb\b|housing estate|outskirts|south of cork city centre|southern suburb|1 mile south|3 kilometres from the city centre|st\. anne's park|blanchardstown|rathmines|clonskeagh|dún laoghaire|dun laoghaire|bray|greystones|lucan|swords|tallaght|raheny|ringsend|briarhill|carrigaline|leixlip|glanmire/.test(
      plain,
    )
  ) {
    return "Suburban";
  }

  return "Urban";
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

main().catch((error: unknown) => {
  console.error("EPA build failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
