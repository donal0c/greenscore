import { beforeEach, describe, expect, it } from "vitest";

import { __resetAirQualityCache } from "../src/fetchers.js";
import { __resetRateLimitStore, app } from "../src/server.js";

describe("server", () => {
  beforeEach(() => {
    process.env.MOCK_MODE = "true";
    __resetAirQualityCache();
    __resetRateLimitStore();
  });

  it("serves the homepage", async () => {
    const response = await app.request("http://localhost/");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("GreenScore");
  });

  it("returns a score payload for Blackrock", async () => {
    const response = await app.request("http://localhost/api/score/Blackrock%20Dublin");
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.total).toBeGreaterThanOrEqual(65);
    expect(payload.total).toBeLessThanOrEqual(85);
    expect(payload.grade).toBe("B");
    expect(payload.mock).toBe(true);
    expect(payload.factors).toHaveLength(5);
    expect(payload.scoredFactors).toBe(5);
    expect(payload.availableFactors).toBe(5);
  });

  it("returns 400 for invalid addresses", async () => {
    const response = await app.request("http://localhost/api/score/xyz123invalid");
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "address not found" });
  });

  it("returns 400 for whitespace-only addresses", async () => {
    const response = await app.request("http://localhost/api/score/%20");
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "address required" });
  });

  it("returns 400 for oversized addresses", async () => {
    const response = await app.request(`http://localhost/api/score/${"a".repeat(501)}`);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "address too long" });
  });

  it("handles unicode addresses safely", async () => {
    const response = await app.request("http://localhost/api/score/Dingle%20%2F%20Daingean%20U%C3%AD%20Ch%C3%BAis");
    expect(response.status).toBe(400);
  });

  it("sums weighted scores close to total", async () => {
    const response = await app.request("http://localhost/api/score/Blackrock%20Dublin");
    const payload = await response.json();
    const sum = payload.factors.reduce((value, factor) => value + factor.weightedScore, 0);
    expect(Math.round(sum)).toBe(payload.total);
  });

  it("enforces rate limiting", async () => {
    const requests = Array.from({ length: 11 }, () =>
      app.request("http://localhost/api/score/Blackrock%20Dublin", { headers: { "x-forwarded-for": "1.2.3.4" } }),
    );
    const responses = await Promise.all(requests);
    expect(responses.at(-1)?.status).toBe(429);
  });
});
