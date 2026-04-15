import { describe, expect, it } from "vitest";

import { distanceMetres, irishGridToWgs84, wgs84ToIrishGrid } from "../src/coordinates.js";

describe("coordinates", () => {
  it("converts Blackrock Dublin into Irish Grid coordinates", () => {
    const point = wgs84ToIrishGrid(53.3018, -6.1788);
    expect(point.easting).toBeGreaterThan(321000);
    expect(point.easting).toBeLessThan(322000);
    expect(point.northing).toBeGreaterThan(229000);
    expect(point.northing).toBeLessThan(230000);
  });

  it("converts Dublin city centre into Irish Grid coordinates", () => {
    const point = wgs84ToIrishGrid(53.3333, -6.25);
    expect(point.easting).toBeGreaterThan(316000);
    expect(point.easting).toBeLessThan(317000);
    expect(point.northing).toBeGreaterThan(232300);
    expect(point.northing).toBeLessThan(233300);
  });

  it("round trips with very small loss", () => {
    const original = { lat: 53.3018, lon: -6.1788 };
    const grid = wgs84ToIrishGrid(original.lat, original.lon);
    const result = irishGridToWgs84(grid.easting, grid.northing);
    expect(Math.abs(result.lat - original.lat)).toBeLessThan(0.001);
    expect(Math.abs(result.lon - original.lon)).toBeLessThan(0.001);
  });

  it("returns zero for identical points", () => {
    expect(distanceMetres({ easting: 321000, northing: 231000 }, { easting: 321000, northing: 231000 }))
      .toBe(0);
  });

  it("calculates Blackrock to Ballyfermot at about 11.5km", () => {
    const distance = distanceMetres(
      { easting: 321000, northing: 231000 },
      { easting: 309839, northing: 233454 },
    );
    expect(distance).toBeGreaterThan(11000);
    expect(distance).toBeLessThan(12000);
  });

  it("is symmetric regardless of argument order", () => {
    const a = { easting: 321000, northing: 231000 };
    const b = { easting: 309839, northing: 233454 };
    expect(distanceMetres(a, b)).toBe(distanceMetres(b, a));
  });

  it("uses lon-lat order internally instead of lat-lon", () => {
    const correct = wgs84ToIrishGrid(53.3018, -6.1788);
    const incorrect = wgs84ToIrishGrid(-6.1788, 53.3018);
    expect(Math.abs(correct.easting - incorrect.easting)).toBeGreaterThan(1000);
  });
});
