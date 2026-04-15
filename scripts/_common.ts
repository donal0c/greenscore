import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const projectRoot = process.cwd();
export const dataDir = path.join(projectRoot, "data");
export const tempDir = path.join(dataDir, "tmp");

export async function ensureDir(dirPath: string): Promise<void> {
  await fs.promises.mkdir(dirPath, { recursive: true });
}

export async function downloadToFile(
  url: string,
  outputPath: string,
  init?: RequestInit,
): Promise<void> {
  const response = await fetch(url, init);

  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status}) for ${url}`);
  }

  await ensureDir(path.dirname(outputPath));
  await pipeline(
    Readable.fromWeb(response.body as any),
    fs.createWriteStream(outputPath),
  );
}

export async function downloadText(
  url: string,
  init?: RequestInit,
): Promise<string> {
  const response = await fetch(url, init);

  if (!response.ok) {
    throw new Error(`Request failed (${response.status}) for ${url}`);
  }

  return response.text();
}

export async function writeJson(
  outputPath: string,
  data: unknown,
): Promise<void> {
  await ensureDir(path.dirname(outputPath));
  await fs.promises.writeFile(outputPath, `${JSON.stringify(data, null, 2)}\n`);
}

export async function downloadPaginatedGeoJson(
  baseUrl: string,
  options: {
    outFields: string;
    orderByFields: string;
    pageSize?: number;
  },
): Promise<{
  type: "FeatureCollection";
  features: Array<{ type: string; geometry: unknown; properties: Record<string, unknown> }>;
}> {
  const pageSize = options.pageSize ?? 2000;
  const features: Array<{
    type: string;
    geometry: unknown;
    properties: Record<string, unknown>;
  }> = [];

  for (let offset = 0; ; offset += pageSize) {
    const query = new URLSearchParams({
      where: "1=1",
      outFields: options.outFields,
      returnGeometry: "true",
      f: "geojson",
      outSR: "4326",
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      orderByFields: options.orderByFields,
    });
    const responseText = await downloadText(`${baseUrl}/query?${query.toString()}`);
    const page = JSON.parse(responseText) as {
      features?: Array<{ type: string; geometry: unknown; properties: Record<string, unknown> }>;
      properties?: { exceededTransferLimit?: boolean };
    };
    const pageFeatures = page.features ?? [];

    features.push(...pageFeatures);
    console.log(
      `GeoJSON download: fetched ${features.length.toLocaleString()} features from ${baseUrl}`,
    );

    if (pageFeatures.length < pageSize || !page.properties?.exceededTransferLimit) {
      break;
    }
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

export async function downloadPaginatedGeoJsonToFile(
  baseUrl: string,
  outputPath: string,
  options: {
    outFields: string;
    orderByFields: string;
    pageSize?: number;
  },
): Promise<number> {
  const pageSize = options.pageSize ?? 2000;
  await ensureDir(path.dirname(outputPath));

  const stream = fs.createWriteStream(outputPath, { encoding: "utf8" });
  stream.write('{"type":"FeatureCollection","features":[\n');

  let total = 0;
  let first = true;

  for (let offset = 0; ; offset += pageSize) {
    const query = new URLSearchParams({
      where: "1=1",
      outFields: options.outFields,
      returnGeometry: "true",
      f: "geojson",
      outSR: "4326",
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      orderByFields: options.orderByFields,
    });
    const responseText = await downloadText(`${baseUrl}/query?${query.toString()}`);
    const page = JSON.parse(responseText) as {
      features?: Array<{ type: string; geometry: unknown; properties: Record<string, unknown> }>;
      properties?: { exceededTransferLimit?: boolean };
    };
    const pageFeatures = page.features ?? [];

    for (const feature of pageFeatures) {
      const prefix = first ? "" : ",\n";
      if (!stream.write(`${prefix}${JSON.stringify(feature)}`)) {
        await new Promise<void>((resolve) => stream.once("drain", resolve));
      }
      first = false;
      total += 1;
    }

    console.log(
      `GeoJSON download: fetched ${total.toLocaleString()} features from ${baseUrl}`,
    );

    if (pageFeatures.length < pageSize || !page.properties?.exceededTransferLimit) {
      break;
    }
  }

  stream.write("\n]}\n");
  await new Promise<void>((resolve, reject) => {
    stream.end(() => resolve());
    stream.on("error", reject);
  });

  return total;
}

export function toNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (!value) {
    return 0;
  }

  const parsed = Number(String(value).trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function logProgress(
  label: string,
  count: number,
  every: number,
): void {
  if (count > 0 && count % every === 0) {
    console.log(`${label}: parsed ${count.toLocaleString()} records...`);
  }
}
