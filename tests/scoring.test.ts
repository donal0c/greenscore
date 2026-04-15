import { describe, expect, it } from "vitest";

import {
  computeScore,
  gradeForScore,
  scoreAirQuality,
  scoreBer,
  scoreFlood,
  scoreTransport,
  scoreWalkability,
} from "../src/scoring.js";
import type { ComputeScoreInput } from "../src/types.js";

function baseInput(): ComputeScoreInput {
  return {
    address: "Blackrock Dublin",
    displayName: "Blackrock, County Dublin",
    durationMs: 123,
    mock: true,
    ber: { data: { area: "County Dublin", avg_ber_rating: "B2", pct_a_b_rated: 32, data_notes: "" }, error: null, mock: true },
    flood: { data: { inFloodZone: true, fluvialFeatures: 75, coastalFeatures: 0 }, error: null, mock: true },
    walkability: {
      data: {
        supermarkets: ["SuperValu", "Centra", "Marks"],
        schools: ["School 1", "School 2", "School 3", "School 4", "School 5", "School 6"],
        parks: ["Park 1", "Park 2", "Park 3", "Park 4"],
        pharmacies: ["P1", "P2", "P3", "P4", "P5"],
        cafes_restaurants: ["C1", "C2", "C3", "C4", "C5", "C6"],
        healthcare: ["Blackrock Clinic"],
        gyms: ["G1", "G2", "G3", "G4", "G5"],
      },
      error: null,
      mock: true,
    },
    transport: {
      data: {
        bus_routes: [{ route: "Multiple routes available", stops: ["Stop A"] }],
        train_stations: [{ name: "Blackrock", type: "DART Station", lines: ["DART Line"] }],
        luas_stops: [],
      },
      error: null,
      mock: true,
    },
    airQuality: {
      data: {
        nearestStation: "Dun Laoghaire D13",
        stationCode: "D13",
        distanceKm: 3.8,
        areaClassification: "Suburban",
        stationClassification: "Background",
      },
      error: null,
      mock: true,
    },
  };
}

describe("scoring", () => {
  it("computes the Blackrock mock score as 72 / B", () => {
    const result = computeScore(baseInput());
    expect(result.total).toBe(72);
    expect(result.grade).toBe("B");
  });

  it("uses fallback values when one factor is null", () => {
    const input = baseInput();
    input.transport = { data: null, error: "Gemini failed", mock: true };
    const result = computeScore(input);
    expect(result.degraded).toBe(true);
    expect(result.scoredFactors).toBe(5);
    expect(result.factors.find((factor) => factor.name === "Public Transport")?.rawScore).toBe(0);
  });

  it("still returns a score when all factors are null", () => {
    const input = baseInput();
    input.ber = { data: null, error: "ber failed", mock: true };
    input.flood = { data: null, error: "flood failed", mock: true };
    input.walkability = { data: null, error: "walk failed", mock: true };
    input.transport = { data: null, error: "transport failed", mock: true };
    input.airQuality = { data: null, error: "air failed", mock: true };
    const result = computeScore(input);
    expect(result.degraded).toBe(true);
    expect(result.scoredFactors).toBe(5);
    expect(result.total).toBe(51);
  });

  it("scores flood correctly across scenarios", () => {
    expect(scoreFlood({ inFloodZone: false, fluvialFeatures: 0, coastalFeatures: 0 })).toBe(100);
    expect(scoreFlood({ inFloodZone: true, fluvialFeatures: 2, coastalFeatures: 0 })).toBe(40);
    expect(scoreFlood({ inFloodZone: true, fluvialFeatures: 0, coastalFeatures: 2 })).toBe(60);
    expect(scoreFlood({ inFloodZone: true, fluvialFeatures: 2, coastalFeatures: 2 })).toBe(20);
    expect(scoreFlood(null)).toBe(70);
  });

  it("scores BER tiers correctly", () => {
    expect(scoreBer({ area: "", avg_ber_rating: "", pct_a_b_rated: 55, data_notes: "" })).toBe(90);
    expect(scoreBer({ area: "", avg_ber_rating: "", pct_a_b_rated: 35, data_notes: "" })).toBe(70);
    expect(scoreBer({ area: "", avg_ber_rating: "", pct_a_b_rated: 20, data_notes: "" })).toBe(55);
    expect(scoreBer({ area: "", avg_ber_rating: "", pct_a_b_rated: 10, data_notes: "" })).toBe(40);
    expect(scoreBer(null)).toBe(70);
  });

  it("scores walkability from category coverage and bonuses", () => {
    expect(
      scoreWalkability({
        supermarkets: ["1"],
        schools: ["1"],
        parks: ["1"],
        pharmacies: ["1"],
        cafes_restaurants: ["1"],
        healthcare: ["1"],
        gyms: ["1"],
      }),
    ).toBe(72);
    expect(
      scoreWalkability({
        supermarkets: ["1"],
        schools: ["1"],
        parks: ["1"],
        pharmacies: [],
        cafes_restaurants: [],
        healthcare: [],
        gyms: [],
      }),
    ).toBe(34);
    expect(
      scoreWalkability({
        supermarkets: [],
        schools: [],
        parks: [],
        pharmacies: [],
        cafes_restaurants: [],
        healthcare: [],
        gyms: [],
      }),
    ).toBe(5);
    expect(scoreWalkability(null)).toBe(50);
  });

  it("scores transport correctly", () => {
    expect(
      scoreTransport({
        bus_routes: [],
        train_stations: [{ name: "Blackrock", type: "DART Station", lines: ["DART"] }],
        luas_stops: [],
      }),
    ).toBe(70);
    expect(
      scoreTransport({
        bus_routes: [{ route: "46A", stops: [] }],
        train_stations: [],
        luas_stops: [],
      }),
    ).toBe(20);
    expect(
      scoreTransport({
        bus_routes: [{ route: "Multiple routes available", stops: [] }],
        train_stations: [],
        luas_stops: [],
      }),
    ).toBe(10);
    expect(scoreTransport({ bus_routes: [], train_stations: [], luas_stops: [] })).toBe(0);
    expect(scoreTransport(null)).toBe(0);
  });

  it("scores air quality correctly", () => {
    expect(
      scoreAirQuality({
        nearestStation: "Rural Station",
        stationCode: "R1",
        distanceKm: 3,
        areaClassification: "Rural",
        stationClassification: "Background",
      }),
    ).toBe(90);
    expect(
      scoreAirQuality({
        nearestStation: "Suburban Station",
        stationCode: "S1",
        distanceKm: 3,
        areaClassification: "Suburban",
        stationClassification: "Background",
      }),
    ).toBe(75);
    expect(
      scoreAirQuality({
        nearestStation: "Urban Station",
        stationCode: "U1",
        distanceKm: 3,
        areaClassification: "Urban",
        stationClassification: "Background",
      }),
    ).toBe(60);
    expect(
      scoreAirQuality({
        nearestStation: "Far Station",
        stationCode: "F1",
        distanceKm: 25,
        areaClassification: "Urban",
        stationClassification: "Background",
      }),
    ).toBe(80);
    expect(scoreAirQuality(null)).toBe(70);
  });

  it("maps grade thresholds correctly", () => {
    expect(gradeForScore(80)).toBe("A");
    expect(gradeForScore(79)).toBe("B");
    expect(gradeForScore(65)).toBe("B");
    expect(gradeForScore(64)).toBe("C");
    expect(gradeForScore(50)).toBe("C");
    expect(gradeForScore(49)).toBe("D");
    expect(gradeForScore(35)).toBe("D");
    expect(gradeForScore(34)).toBe("F");
    expect(gradeForScore(20)).toBe("F");
  });
});
