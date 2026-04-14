# GreenScore v2 — Project Plan
*Real-data Irish property sustainability scoring*

---

## Product Definition

GreenScore takes any Irish address or Eircode, geocodes it via Nominatim, queries five real public data sources in parallel (OPW flood maps, Gemini Maps for walkability, Gemini Maps for transport, EPA air quality station network, and Gemini Search for area BER/energy context), then computes a 0–100 sustainability score with a per-factor breakdown. The result is served as JSON via a lightweight Hono server and rendered in a dark-themed browser UI. There is no database, no authentication, and no deployment target — it runs locally, queries live APIs, and returns a scored result in under five seconds.

---

## Scoring Factors

```
GreenScore = (BER × 0.25) + (Flood × 0.20) + (Walkability × 0.25) + (Transport × 0.20) + (AirQuality × 0.10)
```

### Factor 1 — BER / Energy (25%)

**Data source:** Gemini Search grounding (Google Search tool)

No per-address BER API exists. The SEAI NDBER tool is an ASP.NET web form, not a REST API. Instead we use Gemini Search to retrieve area-level BER statistics.

**BER extraction rule (deterministic):**
- Gemini Search prompt: `"What percentage of homes in {county}, Ireland are rated A or B on the BER scale?"`
- Where `{county}` is extracted from Nominatim's `address.county` field (e.g. "County Dublin")
- Attempt `extractJSON()` on the response — if it returns a valid object with numeric `pct_a_b_rated`, use it
- If JSON extraction fails, extract the first number matching `/\b(\d+)%/` from the response text → use as `pct_a_b_rated`
- If no number found, use national default: `pct_a_b_rated = 31`
**BER scoring terminology:**
- `pct_a_b_rated` = the raw percentage from Gemini (e.g. 32 = 32% A/B rated) — **internal data, not exposed in the API response**
- `rawScore` (in the API response) = the **mapped 0-100 sustainability score** produced by applying tiers to `pct_a_b_rated`:
  - ≥50% → rawScore 90, 30–49% → rawScore 70, 15–29% → rawScore 55, <15% → rawScore 40
- Example (Blackrock): `pct_a_b_rated = 32` → 30–49% tier → `rawScore = 70` → `weightedScore = 70×0.25 = 17.5`
- Fallback if Gemini fails entirely: `pct_a_b_rated = 31` (national average) → 30–49% tier → `rawScore = 70`

**Scoring logic:**
- Prompt Gemini Search for BER distribution in the address area (county from Nominatim `address.county` field)
- Parse the estimated % of A/B rated homes in the area
- Map to score: ≥50% A/B → rawScore 90, 30–49% → rawScore 70, 15–29% → rawScore 55, <15% → rawScore 40
- Fallback if Gemini fails entirely: `pct_a_b_rated = 31` (national average), rawScore = 70 (30–49% tier)

**National baseline (real data as of Q2 2025):**
- National average BER: C2
- ~31% of homes rated A or B nationally
- Dublin County: 26% A-rated (above national average)
- Dublin 18: 42% A-rated (high-end suburban)

---

### Factor 2 — Flood Risk (20%)

**Data source:** OPW CFRAM WFS at `https://www.floodinfo.ie/geoserver/wfs`

Query layers `ex_w_h_100` (fluvial 1% AEP) and `ex_w_c_100` (coastal 1% AEP) with a 500m BBOX around the converted Irish Grid coordinates.

**Scoring logic:**
- 0 features in both layers → score 100 (no designated flood zone)
- Features in coastal layer only → score 60
- Features in fluvial layer only → score 40
- Features in both layers → score 20

**Key insight:** CFRAM only covers designated Flood Risk Areas. Most of rural Ireland returns 0 features — this is correct, not a data gap. Treat 0 as "no flood zone designation" → full score.

**Note on fixture data:** The Blackrock fixture uses `fluvialFeatures: 75, coastalFeatures: 0`. The 186-feature count in earlier research referred to a much wider Dublin Bay BBOX; the canonical 1km BBOX around Blackrock Irish Grid coords (321000, 231000) returns 75 fluvial features and 0 coastal features. These are stored in two separate fixture files: `cfram_fluvial_blackrock.json` and `cfram_coastal_blackrock.json`.

---

### Factor 3 — Walkability (25%)

**Data source:** Gemini Maps grounding (`googleMaps: {}` tool)

Prompt returns named amenities by category. Do NOT use Gemini's walkability_score field — it is inconsistent (Dingle rural scored 92, Blackrock urban scored 54).

**Scoring logic — count filled categories:**
- Each of 7 categories counts: supermarkets, schools, parks, pharmacies, cafes_restaurants, healthcare, gyms
- Each category with ≥1 result → +1 point (max 7 points)
- Bonus: if any of the above has ≥5 results → additional +0.5 point per category
- Map to 0–100 using formula: `score = Math.round(points / 10.5 * 100 + 5)` (examples: 0 cats→5, 3→34, 7→72, 7+4 bonuses→91)
- If Gemini returns prose instead of JSON → attempt keyword extraction, fallback to 40

---

### Factor 4 — Public Transport (20%)

**Data source:** Gemini Maps grounding (same client, different prompt)

**Scoring logic — concrete thresholds:**
- If `train_stations` array has ≥1 DART/Luas/rail entry → base score 70
  - If `bus_routes` non-empty AND no route matches "Multiple routes available" → +20 (specific bus)
  - If `bus_routes` non-empty but all routes are generic ("Multiple routes available") → +10
  - Max 90 with train + generic bus
- If no train but specific bus routes → score 20
- If no train but only generic bus → score 10
- No train, no bus → score 0
- Cap at 100
- If Gemini returns prose instead of JSON → parse text for keywords "DART", "Luas", "train station", "bus stop"

**Key insight:** Bus route numbers are unreliable from Gemini (returns "Multiple routes available"). Treat bus as binary: present or not. DART/train detection is reliable.

---

### Factor 5 — Air Quality (10%)

**Data source:** EPA GIS WFS at `https://gis.epa.ie/geoserver/EPA/ows`

Query layer `EPA:AIR_MonitoringSites` to get all 74 current monitoring stations. Find the nearest station to the address using Irish Grid distance.

**Scoring logic:**
- Nearest station ≤5km AND Station_Classification = "Background" AND Area_Classification = "Rural" → 90
- Nearest station ≤5km AND Area_Classification = "Suburban" → 75
- Nearest station ≤5km AND Area_Classification = "Urban" → 60
- Nearest station 5–20km → 75 (assume reasonable air quality)
- Nearest station >20km → 80 (likely rural = clean, no monitoring = no known pollution)
- Fallback if EPA WFS fails → 70 (national baseline)

---

## Coordinate System Strategy

All geocoding returns **WGS84** (lat/lng decimal degrees). OPW CFRAM and EPA AIR_MonitoringSites use **Irish National Grid EPSG:29903** (Easting/Northing in metres).

**Conversion library:** `proj4` (npm package `proj4`, TypeScript types `@types/proj4`)

This is a TypeScript project — `pyproj` is Python-only. `proj4` is the JavaScript equivalent and handles EPSG:29903 correctly.

```typescript
import proj4 from "proj4";

// Define Irish National Grid projection
proj4.defs("EPSG:29903", "+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +ellps=mod_airy +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 +units=m +no_defs");

export function wgs84ToIrishGrid(lat: number, lon: number): { easting: number; northing: number } {
  const [easting, northing] = proj4("EPSG:4326", "EPSG:29903", [lon, lat]);
  return { easting, northing };
}
```

**Known reference points (for test validation):**
- Dublin city centre (53.33°N, -6.25°E) → ~E:313000, N:234000
- Blackrock (53.30°N, -6.18°E) → ~E:321000, N:231000
- Note: proj4 takes [lon, lat] order (not lat/lon) — this is a common gotcha

---

## Error Handling Philosophy

**Graceful degradation.** If any single data source fails, the score is still computed from the remaining factors. All factors always contribute using fallback values when a data source fails.

Rules:
1. Each fetcher catches its own errors and returns `{ data: null, error: string, mock: boolean }`
2. The scoring engine accepts null data from fetchers
3. If a factor's data is null (API failed), use its **fallback rawScore**: BER→70, AirQuality→70, Walkability→50, Transport→0, Flood→70. Weights are NEVER renormalised. `scoredFactors` always = 5.
4. The response includes `{ availableFactors: 5, scoredFactors: 5, degraded: true }` when any factor used a fallback.
5. If geocoding fails → return HTTP 400 ("address not found")
6. If a server/network error prevents all scoring → return HTTP 503
7. There is NO "all null = 503" path. All-null still returns a degraded score using all fallbacks.

---

## Architecture

### File Structure

```
greenscore/
├── src/
│   ├── server.ts          — Hono server: GET / (UI) + GET /api/score/:address
│   ├── scoring.ts         — computeScore(): takes fetcher results → { total, grade, factors }
│   ├── fetchers.ts        — All 5 data fetchers + MOCK_MODE support
│   ├── coordinates.ts     — wgs84ToIrishGrid(), distanceMetres() using proj4
│   ├── gemini.ts          — Shared Gemini client, JSON extraction helper, prose fallback
│   └── types.ts           — Shared TypeScript types for fetcher results, score response
├── public/
│   └── index.html         — Single-file dark UI: search + score gauge + factor cards
├── fixtures/              — Realistic mock data derived from real API responses
│   ├── nominatim_blackrock.json
│   ├── cfram_fluvial_blackrock.json
│   ├── cfram_coastal_blackrock.json
│   ├── gemini_walkability_blackrock.json
│   ├── gemini_transport_blackrock.json
│   ├── gemini_ber_blackrock.json
│   └── epa_stations.json
├── tests/
│   ├── coordinates.test.ts — proj4 conversion accuracy tests
│   ├── fetchers.test.ts    — Fetcher logic tests (mock mode)
│   ├── scoring.test.ts     — Scoring algorithm unit tests
│   └── server.test.ts      — Hono route integration tests
├── PLAN.md                — This file
├── BEADS.md               — Build sequence and bead definitions
├── AGENTS.md              — Build instructions for Codex agents
├── README.md              — Product documentation
├── package.json           — Dependencies
├── tsconfig.json          — TypeScript config
└── .env.example           — Environment variable template
```

### Data Flow

```
User request: GET /api/score/Blackrock%20Dublin
        ↓
server.ts: decode address
        ↓
fetchers.ts: geocodeAddress(address)
  → Nominatim: GET /search?q=...&countrycodes=ie
  → Returns { lat, lon, displayName, county }
  → Convert to Irish Grid: wgs84ToIrishGrid(lat, lon) → { easting, northing }
        ↓
Promise.allSettled([               ← PARALLEL, all 5 at once
  fetchFloodRisk(easting, northing),
  fetchWalkability(address),
  fetchTransport(address),
  fetchBer(county),
  fetchAirQuality(easting, northing)
])
        ↓
scoring.ts: computeScore(results)
  → Apply fallback rawScores for any null factors (weights unchanged)
  → Map each result to 0-100 score
  → Compute weighted total
  → Assign grade (A/B/C/D/F)
        ↓
Response: { address, displayName, total, grade, factors[], scoredFactors, availableFactors, mock, durationMs, degraded? }
```

---

## Tech Decisions & Rationale

### Why proj4 (not pyproj)
This is a TypeScript/Node.js project. `pyproj` is a Python library and cannot be used here. `proj4` is the JavaScript equivalent, well-maintained, and correctly handles EPSG:29903 (Irish National Grid) via the `+towgs84` datum shift parameters. Accuracy is within 1m for Irish coordinates — more than sufficient for 500m BBOX queries.

### Why Hono
Lightweight, zero-dependency HTTP framework. No build step required (runs directly with `tsx`). Better TypeScript support than Express. Has request/response helpers that simplify the API layer. Matches the existing v1 stack.

### Why parallel API calls
The 5 data sources are independent. Sequential calls would take 5–15 seconds. `Promise.allSettled()` runs all 5 simultaneously, so the bottleneck is the slowest single call (~2–3s for Gemini). `allSettled` (not `all`) means one failure doesn't abort the others.

### How to handle Gemini returning prose instead of JSON
Known issue: Galway transport query returned a prose paragraph instead of JSON. Strategy:
1. Always request JSON explicitly in the prompt
2. Try to extract from markdown fence: `/```json\n?([\s\S]*?)\n?```/`
3. If that fails, try raw `JSON.parse()` on the full response text
4. If that fails, use keyword extraction from prose (look for "DART", "Luas", "train station", etc.)
5. If all fail, return `{ score: null, error: "unparseable response" }`

All of this is in `gemini.ts → extractJSON()`.

### How to handle CFRAM returning 0 features
0 features is NOT an error — it means the address is not in a designated CFRAM Flood Risk Area. Most of rural Ireland has no CFRAM coverage. Return `{ inFloodZone: false, fluvialFeatures: 0, coastalFeatures: 0 }` → score 100.

---

## Dependencies

### Runtime

```json
{
  "hono": "^4.7.0",
  "@hono/node-server": "^1.13.0",
  "@google/genai": "^1.50.0",
  "proj4": "^2.15.0",
  "tsx": "^4.19.0"
}
```

### Dev

```json
{
  "typescript": "^5.7.0",
  "@types/node": "^22.0.0",
  "@types/proj4": "^2.5.5",
  "vitest": "^3.0.0",
  "@vitest/coverage-v8": "^3.0.0"
}
```

### Environment Variables

```bash
# Required for real mode
GOOGLE_APPLICATION_CREDENTIALS=~/gcp-keys/vertexai.json   # Vertex AI auth (Gemini)

# Optional
MOCK_MODE=false           # Set true to use fixtures (no API keys needed)
PORT=3333                 # Server port

# Gemini config (baked into gemini.ts)
GEMINI_PROJECT=alludiumai-backend
GEMINI_LOCATION=global
GEMINI_MODEL=gemini-2.5-flash
```

**Note:** `GOOGLE_APPLICATION_CREDENTIALS` points to a service account JSON key that has Vertex AI user permissions. This is NOT a simple API key — it's a GCP service account. The path `~/gcp-keys/vertexai.json` is the expected location on Donal's machine.

---

## Mock Mode

`MOCK_MODE=true` loads fixture files from `fixtures/` instead of calling real APIs. Fixtures are realistic data derived from actual API responses documented in `research/api-deep-dive.md`.

**Acceptance test in mock mode:**
```bash
MOCK_MODE=true npx tsx src/server.ts
curl "http://localhost:3333/api/score/Blackrock%20Dublin"
# Expected: { total: ~72, grade: "B", mock: true }
# (total ~72 = grade B, since A requires >= 80)
```

Mock fixtures are fixed — tests are deterministic against them. Real API calls may return slightly different values depending on current data.
