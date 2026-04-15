import fs from "node:fs";
import path from "node:path";

import { parse } from "csv-parse";

import type { SapsHousingData } from "../src/types.js";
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
  "https://www.cso.ie/en/media/csoie/census/census2022/SAPS_2022_Small_Area_UR_171024.csv";
const BOUNDARY_SERVICE_URL =
  "https://services-eu1.arcgis.com/BuS9rtTsYEV5C0xh/arcgis/rest/services/CensusHub2022_T6_1_SA/FeatureServer/0";

const CSV_PATH = path.join(tempDir, "SAPS_2022_Small_Area_UR_171024.csv");
const OUTPUT_PATH = path.join(dataDir, "saps-housing.json");
const BOUNDARY_PATH = path.join(dataDir, "small-areas.geojson");

async function main(): Promise<void> {
  await ensureDir(tempDir);

  console.log(`Downloading SAPS CSV from ${CSV_URL}...`);
  await downloadToFile(CSV_URL, CSV_PATH);

  console.log(`Downloading small area boundaries to ${BOUNDARY_PATH}...`);
  await downloadPaginatedGeoJsonToFile(BOUNDARY_SERVICE_URL, BOUNDARY_PATH, {
    outFields: "GUID,GEOGID,GEOGDESC,ED_ID_STR,ED_ENGLISH",
    orderByFields: "ObjectId",
  });

  const records = await parseSaps();
  await writeJson(OUTPUT_PATH, records);
  await fs.promises.rm(CSV_PATH, { force: true });

  console.log(`SAPS build complete: ${records.length.toLocaleString()} areas written to ${OUTPUT_PATH}`);
}

async function parseSaps(): Promise<SapsHousingData[]> {
  const parser = fs.createReadStream(CSV_PATH).pipe(
    parse({
      columns: true,
      bom: true,
      skip_empty_lines: true,
    }),
  );

  const records: SapsHousingData[] = [];
  let count = 0;

  for await (const row of parser) {
    const record = row as Record<string, string>;
    records.push({
      smallAreaId: record.GUID,
      pre1919: toNumber(record.T6_2_PRE19H),
      y1919to1945: toNumber(record.T6_2_19_45H),
      y1946to1960: toNumber(record.T6_2_46_60H),
      y1961to1970: toNumber(record.T6_2_61_70H),
      y1971to1980: toNumber(record.T6_2_71_80H),
      y1981to1990: toNumber(record.T6_2_81_90H),
      y1991to2000: toNumber(record.T6_2_91_00H),
      y2001to2010: toNumber(record.T6_2_01_10H),
      y2011to2015: toNumber(record.T6_2_11_15H),
      y2016plus: toNumber(record.T6_2_16LH),
      notStated: toNumber(record.T6_2_NSH),
      total: toNumber(record.T6_2_TH),
    });

    count += 1;
    logProgress("SAPS", count, 5000);
  }

  return records;
}
main().catch(async (error: unknown) => {
  console.error("SAPS build failed:", error instanceof Error ? error.message : error);
  await fs.promises.rm(CSV_PATH, { force: true }).catch(() => undefined);
  process.exit(1);
});
