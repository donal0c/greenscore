import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { haversineKm, toIrishGrid } from "../src/coordinates.js";

const routingKeysPath = path.resolve(
  process.cwd(),
  "data/eircode-routing-keys.tsv",
);

describe("toIrishGrid", () => {
  it("returns expected range for Blackrock", () => {
    const result = toIrishGrid(53.3018, -6.1788);

    expect(result.easting).toBeGreaterThanOrEqual(321000);
    expect(result.easting).toBeLessThanOrEqual(322000);
    expect(result.northing).toBeGreaterThanOrEqual(226000);
    expect(result.northing).toBeLessThanOrEqual(232000);
  });

  it("returns expected range for Dublin city centre", () => {
    const result = toIrishGrid(53.3446, -6.2672);

    expect(result.easting).toBeGreaterThanOrEqual(315000);
    expect(result.easting).toBeLessThanOrEqual(318000);
    expect(result.northing).toBeGreaterThanOrEqual(231000);
    expect(result.northing).toBeLessThanOrEqual(236000);
  });

  it("places Galway west of the Irish Grid origin", () => {
    const result = toIrishGrid(53.2744, -9.0491);

    expect(result.easting).toBeLessThan(200000);
  });
});

describe("haversineKm", () => {
  it("returns zero for the same point", () => {
    const point = { lat: 53.3018, lng: -6.1788 };

    expect(haversineKm(point, point)).toBe(0);
  });

  it("returns the expected range for Blackrock to Dublin city centre", () => {
    const distance = haversineKm(
      { lat: 53.3018, lng: -6.1788 },
      { lat: 53.3446, lng: -6.2672 },
    );

    expect(distance).toBeGreaterThanOrEqual(7.0);
    expect(distance).toBeLessThanOrEqual(8.0);
  });
});

describe("routing key TSV", () => {
  it("exists with at least 130 rows", () => {
    const lines = fs
      .readFileSync(routingKeysPath, "utf8")
      .trim()
      .split(/\r?\n/);

    expect(lines.length).toBeGreaterThanOrEqual(130);
  });

  it("contains the A94 Blackrock routing key", () => {
    const lines = fs
      .readFileSync(routingKeysPath, "utf8")
      .trim()
      .split(/\r?\n/);

    const entry = lines.find((line) => line.split("\t")[1] === "A94");

    expect(entry).toBeDefined();
    expect(entry?.split("\t")[2]).toContain("Blackrock");
  });
});
