#!/usr/bin/env node
// Build verification script for GreenScore Netlify deployment.
// All data files are pre-computed and committed to netlify/data/.
// This script verifies they're present and nothing is missing.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(import.meta.url), "../..");
const DATA_DIR = path.join(ROOT, "netlify", "data");

const REQUIRED_FILES = [
  "transit-lookup.json",
  "small-area-centroids.json",
  "ed-centroids.json",
  "epa-stations.json",
  "saps-housing.json",
  "pobal-deprivation.json",
  "eircode-routing-keys.tsv",
];

let allOk = true;
for (const file of REQUIRED_FILES) {
  const p = path.join(DATA_DIR, file);
  if (!fs.existsSync(p)) {
    console.error(`Missing required data file: ${p}`);
    allOk = false;
  } else {
    const { size } = fs.statSync(p);
    console.log(`✓ ${file} (${(size / 1024).toFixed(0)} KB)`);
  }
}

if (!allOk) {
  console.error("\nBuild failed: missing data files. Run data pipeline scripts first.");
  process.exit(1);
}

console.log("\nAll data files present. GreenScore ready for deployment.");
