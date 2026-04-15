import fs from "node:fs";
import path from "node:path";

import { parse } from "csv-parse";

import type { PobalDeprivationData } from "../src/types.js";
import {
  dataDir,
  downloadPaginatedGeoJsonToFile,
  downloadToFile,
  ensureDir,
  logProgress,
  tempDir,
  toNumber,
  writeJson,
} from "./_common.js";

const CSV_URL =
  "https://data.gov.ie/dataset/91d486e0-b233-4603-891b-37f10748d0bc/resource/0806f07b-b514-4769-bd3d-649da87ad205/download/hp-deprivation-index-scores-2022.csv";
const BOUNDARY_SERVICE_URL =
  "https://services-eu1.arcgis.com/BuS9rtTsYEV5C0xh/arcgis/rest/services/CensusHub2022_T6_1_ED/FeatureServer/0";

const CSV_PATH = path.join(tempDir, "hp-deprivation-index-scores-2022.csv");
const OUTPUT_PATH = path.join(dataDir, "pobal-deprivation.json");
const BOUNDARY_PATH = path.join(dataDir, "electoral-divisions.geojson");

async function main(): Promise<void> {
  await ensureDir(tempDir);

  console.log(`Downloading Pobal CSV from ${CSV_URL}...`);
  await downloadToFile(CSV_URL, CSV_PATH);

  console.log(`Downloading Electoral Division boundaries to ${BOUNDARY_PATH}...`);
  await downloadPaginatedGeoJsonToFile(BOUNDARY_SERVICE_URL, BOUNDARY_PATH, {
    outFields: "ED_ID_STR,ED_ENGLISH",
    orderByFields: "ObjectId",
    pageSize: 500,
  });

  const records = await parsePobal();
  await writeJson(OUTPUT_PATH, records);
  await fs.promises.rm(CSV_PATH, { force: true });

  console.log(`Pobal build complete: ${records.length.toLocaleString()} EDs written to ${OUTPUT_PATH}`);
}

async function parsePobal(): Promise<PobalDeprivationData[]> {
  const parser = fs.createReadStream(CSV_PATH).pipe(
    parse({
      columns: true,
      bom: true,
      skip_empty_lines: true,
    }),
  );

  const records: PobalDeprivationData[] = [];
  let count = 0;

  for await (const row of parser) {
    const record = row as Record<string, string>;
    records.push({
      edId: record.ED_ID_STR,
      edName: record.ED_ENGLISH,
      deprivationScore: toNumber(record.Index22_ED_std_rel_wt),
      category: toNumber(record.Index22_ED_rel_wt_cat),
      label: record.Index22_ED_rel_wt_lab,
    });

    count += 1;
    logProgress("Pobal", count, 1000);
  }

  return records;
}
main().catch(async (error: unknown) => {
  console.error("Pobal build failed:", error instanceof Error ? error.message : error);
  await fs.promises.rm(CSV_PATH, { force: true }).catch(() => undefined);
  process.exit(1);
});
