import { GoogleGenAI } from "@google/genai";

import type { BerData, TransportData, WalkabilityData } from "./types.js";

let ai: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!ai) {
    ai = new GoogleGenAI({
      vertexai: true,
      project: process.env.GEMINI_PROJECT ?? "alludiumai-backend",
      location: process.env.GEMINI_LOCATION ?? "global",
    });
  }
  return ai;
}

export async function callWithRetryAndTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs = 10_000,
  retries = 2,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("timeout")), timeoutMs);
        }),
      ]);
    } catch (error) {
      lastError = error;
      if (attempt === retries) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }

  throw lastError instanceof Error ? lastError : new Error("unknown Gemini error");
}

export function extractJSON(text: string): unknown | null {
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1]);
    } catch {
      // Continue to other parsing strategies.
    }
  }

  const objectMatch = text.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    try {
      return JSON.parse(objectMatch[0]);
    } catch {
      return null;
    }
  }

  return null;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseWalkabilityProse(text: string): WalkabilityData {
  const lowered = text.toLowerCase();
  const has = (pattern: RegExp) => pattern.test(lowered);

  return {
    supermarkets: has(/supermarket|grocery|supervalu|tesco|centra/) ? ["detected"] : [],
    schools: has(/school|college|educat/) ? ["detected"] : [],
    parks: has(/park|playground|green/) ? ["detected"] : [],
    pharmacies: has(/pharmacy|chemist|boots|mccabes/) ? ["detected"] : [],
    cafes_restaurants: has(/cafe|restaurant|coffee|bistro|pub/) ? ["detected"] : [],
    healthcare: has(/clinic|hospital|doctor|gp|medical/) ? ["detected"] : [],
    gyms: has(/gym|fitness|pilates|yoga|leisure/) ? ["detected"] : [],
  };
}

export function parseWalkabilityResponse(text: string): WalkabilityData {
  const parsed = extractJSON(text);
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    return {
      supermarkets: normalizeStringArray(obj.supermarkets),
      schools: normalizeStringArray(obj.schools),
      parks: normalizeStringArray(obj.parks),
      pharmacies: normalizeStringArray(obj.pharmacies),
      cafes_restaurants: normalizeStringArray(obj.cafes_restaurants),
      healthcare: normalizeStringArray(obj.healthcare),
      gyms: normalizeStringArray(obj.gyms),
    };
  }

  return parseWalkabilityProse(text);
}

export function parseTransportProse(text: string): TransportData {
  return {
    bus_routes: /bus|route/i.test(text) ? [{ route: "detected", stops: [] }] : [],
    train_stations: /dart|train|rail|station/i.test(text)
      ? [{ name: "detected", type: "train", lines: [] }]
      : [],
    luas_stops: /luas/i.test(text) ? ["detected"] : [],
  };
}

export function parseTransportResponse(text: string): TransportData {
  const parsed = extractJSON(text);
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const bus_routes = Array.isArray(obj.bus_routes)
      ? obj.bus_routes
          .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
          .map((item) => ({
            route: typeof item.route === "string" ? item.route : "",
            stops: normalizeStringArray(item.stops),
          }))
      : [];
    const train_stations = Array.isArray(obj.train_stations)
      ? obj.train_stations
          .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
          .map((item) => ({
            name: typeof item.name === "string" ? item.name : "",
            type: typeof item.type === "string" ? item.type : "",
            lines: normalizeStringArray(item.lines),
          }))
      : [];

    return {
      bus_routes,
      train_stations,
      luas_stops: normalizeStringArray(obj.luas_stops),
    };
  }

  return parseTransportProse(text);
}

export function parseBerResponse(text: string, county: string): BerData {
  const parsed = extractJSON(text);
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const pct = Number(obj.pct_a_b_rated);
    if (!Number.isNaN(pct)) {
      return {
        area: typeof obj.area === "string" ? obj.area : county,
        avg_ber_rating: typeof obj.avg_ber_rating === "string" ? obj.avg_ber_rating : "C2",
        pct_a_b_rated: pct,
        data_notes: typeof obj.data_notes === "string" ? obj.data_notes : "",
      };
    }
  }

  const percentageMatch = text.match(/\b(\d+)%/);
  if (percentageMatch) {
    return {
      area: county,
      avg_ber_rating: "C2",
      pct_a_b_rated: Number(percentageMatch[1]),
      data_notes: "Parsed from Gemini prose response.",
    };
  }

  return {
    area: county,
    avg_ber_rating: "C2",
    pct_a_b_rated: 31,
    data_notes: "Used national fallback because Gemini returned no parseable BER percentage.",
  };
}

export async function callGeminiMaps(prompt: string): Promise<string> {
  return callWithRetryAndTimeout(async () => {
    const response = await getClient().models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        tools: [{ googleMaps: {} } as never],
        temperature: 0.1,
      },
    });

    return response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  }, 35_000, 1);
}

export async function callGeminiSearch(prompt: string): Promise<string> {
  return callWithRetryAndTimeout(async () => {
    const response = await getClient().models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        tools: [{ googleSearch: {} } as never],
        temperature: 0.1,
      },
    });

    return response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  }, 35_000, 1);
}
