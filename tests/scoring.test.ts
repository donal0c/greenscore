import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type {
  EpaStation,
  GtfsStop,
  OverpassPoi,
  PobalDeprivationData,
  SapsHousingData,
} from "../src/types.js";
import { scoreAir } from "../src/scoring/air.js";
import { scoreDeprivation } from "../src/scoring/deprivation.js";
import { scoreFlood } from "../src/scoring/flood.js";
import { scoreHousing } from "../src/scoring/housing.js";
import { assignGrade, WEIGHTS } from "../src/scoring/index.js";
import { scoreTransport } from "../src/scoring/transport.js";
import { scoreWalkability } from "../src/scoring/walkability.js";

const blackrockFixture = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "fixtures/blackrock.json"), "utf8"),
);
const westportFixture = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "fixtures/rural-westport.json"), "utf8"),
);

describe("scoreWalkability", () => {
  it("scores 5 categories as 70", () => {
    const pois: OverpassPoi[] = [
      poi({ shop: "supermarket" }),
      poi({ amenity: "pharmacy" }),
      poi({ amenity: "doctors" }),
      poi({ amenity: "cafe" }),
      poi({ amenity: "restaurant" }),
    ];

    expect(scoreWalkability(pois).score).toBe(70);
  });

  it("returns zero for a genuine empty area", () => {
    expect(scoreWalkability([])).toEqual({
      score: 0,
      fallback: false,
      detail: "No amenities found within 1km",
    });
  });

  it("uses fallback when overpass fails", () => {
    expect(scoreWalkability([], "all overpass endpoints failed").score).toBe(50);
    expect(scoreWalkability([], "all overpass endpoints failed").fallback).toBe(
      true,
    );
  });
});

describe("scoreTransport", () => {
  it("scores 6 routes with rail as 90", () => {
    const stops: GtfsStop[] = [
      {
        stopId: "1",
        stopName: "Blackrock DART",
        lat: 53.3,
        lng: -6.17,
        routeIds: ["DART", "7", "7A", "46A", "145", "155"],
        routeTypes: [2, 3],
      },
    ];

    expect(scoreTransport(stops).score).toBe(90);
  });

  it("returns zero for no nearby transport", () => {
    expect(scoreTransport([]).score).toBe(0);
    expect(scoreTransport([]).fallback).toBe(false);
  });

  it("uses fallback when data is unavailable", () => {
    expect(scoreTransport([], false)).toEqual({
      score: 30,
      fallback: true,
      detail: "Transport data unavailable",
    });
  });
});

describe("scoreHousing", () => {
  it("matches the raw-count example from the bead text", () => {
    const saps: SapsHousingData = {
      smallAreaId: "x",
      pre1919: 12,
      y1919to1945: 8,
      y1946to1960: 15,
      y1961to1970: 22,
      y1971to1980: 31,
      y1981to1990: 28,
      y1991to2000: 19,
      y2001to2010: 35,
      y2011to2015: 11,
      y2016plus: 7,
      notStated: 4,
      total: 192,
    };

    expect(scoreHousing(saps).score).toBe(50);
  });

  it("matches the fixture-style 35% post-2001 and 25% pre-1960 example", () => {
    const saps: SapsHousingData = {
      smallAreaId: "fixture",
      pre1919: 10,
      y1919to1945: 10,
      y1946to1960: 5,
      y1961to1970: 0,
      y1971to1980: 0,
      y1981to1990: 0,
      y1991to2000: 40,
      y2001to2010: 20,
      y2011to2015: 10,
      y2016plus: 5,
      notStated: 0,
      total: 100,
    };

    expect(scoreHousing(saps).score).toBe(62);
  });

  it("returns fallback for missing housing data", () => {
    expect(scoreHousing(null).score).toBe(50);
    expect(scoreHousing(null).fallback).toBe(true);
  });
});

describe("scoreFlood", () => {
  it("scores fluvial only as 40", () => {
    expect(scoreFlood({ fluvialCount: 75, coastalCount: 0 }).score).toBe(40);
  });

  it("scores coastal only as 60", () => {
    expect(scoreFlood({ fluvialCount: 0, coastalCount: 8 }).score).toBe(60);
  });

  it("scores no features as 100", () => {
    expect(scoreFlood({ fluvialCount: 0, coastalCount: 0 }).score).toBe(100);
  });

  it("uses fallback for unavailable flood data", () => {
    expect(scoreFlood({ fluvialCount: -1, coastalCount: -1 }).score).toBe(70);
  });
});

describe("scoreAir", () => {
  it("scores suburban station within 5km as 75", () => {
    const station: EpaStation & { distanceKm: number } = {
      stationId: "EPA-34",
      name: "Dun Laoghaire",
      lat: 53.29,
      lng: -6.13,
      stationType: "Suburban",
      distanceKm: 3.8,
    };

    expect(scoreAir(station).score).toBe(75);
  });

  it("uses fallback for missing air data", () => {
    expect(scoreAir(null).score).toBe(75);
    expect(scoreAir(null).fallback).toBe(true);
  });
});

describe("scoreDeprivation", () => {
  it("scores a disadvantaged area as 6", () => {
    const pobal: PobalDeprivationData = {
      edId: "x",
      edName: "John's A",
      deprivationScore: -44.92,
      category: 1,
      label: "Extremely Disadvantaged",
    };

    expect(scoreDeprivation(pobal).score).toBe(6);
  });

  it("scores an affluent area as 78", () => {
    const pobal: PobalDeprivationData = {
      edId: "x",
      edName: "Blackrock",
      deprivationScore: 20.4,
      category: 9,
      label: "Very Affluent",
    };

    expect(scoreDeprivation(pobal).score).toBe(78);
  });
});

describe("weights and grades", () => {
  it("weights sum to exactly 1.0", () => {
    const totalWeight = Object.values(WEIGHTS).reduce((sum, value) => sum + value, 0);
    expect(totalWeight).toBe(1);
  });

  it("assigns grade boundaries correctly", () => {
    expect(assignGrade(89)).toBe("A");
    expect(assignGrade(90)).toBe("A+");
    expect(assignGrade(69)).toBe("C");
    expect(assignGrade(70)).toBe("B");
  });
});

describe("fixtures", () => {
  it("matches the Blackrock total and grade", () => {
    const total = Math.round(
      blackrockFixture.expectedScores.walkability * WEIGHTS.walkability +
        blackrockFixture.expectedScores.transport * WEIGHTS.transport +
        blackrockFixture.expectedScores.housing * WEIGHTS.housing +
        blackrockFixture.expectedScores.flood * WEIGHTS.flood +
        blackrockFixture.expectedScores.air * WEIGHTS.air +
        blackrockFixture.expectedScores.deprivation * WEIGHTS.deprivation,
    );

    expect(total).toBe(blackrockFixture.expectedTotal);
    expect(assignGrade(total)).toBe(blackrockFixture.expectedGrade);
  });

  it("matches the Westport total and grade", () => {
    const total = Math.round(
      westportFixture.expectedScores.walkability * WEIGHTS.walkability +
        westportFixture.expectedScores.transport * WEIGHTS.transport +
        westportFixture.expectedScores.housing * WEIGHTS.housing +
        westportFixture.expectedScores.flood * WEIGHTS.flood +
        westportFixture.expectedScores.air * WEIGHTS.air +
        westportFixture.expectedScores.deprivation * WEIGHTS.deprivation,
    );

    expect(total).toBe(westportFixture.expectedTotal);
    expect(assignGrade(total)).toBe(westportFixture.expectedGrade);
  });
});

function poi(tags: OverpassPoi["tags"]): OverpassPoi {
  return {
    id: Math.random(),
    lat: 53.3,
    lon: -6.2,
    tags,
  };
}
