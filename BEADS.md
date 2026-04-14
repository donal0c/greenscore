# GreenScore v2 — Beads

Build phases in order. Each bead is self-sufficient — a Codex agent reading only this bead should know exactly what to build.

---

## Bead: greenscore-v2-b1 — Project Setup + Coordinate Conversion

### Objective
Bootstrap the v2 project: install correct dependencies, configure TypeScript, create shared types, and implement the `coordinates.ts` utility with proj4. This bead produces the foundation every other bead builds on.

### Dependencies
None. Build this first.

### Files to Create/Modify

- `package.json` — Replace with v2 dependencies (see below). Add `npm test` and `npm run typecheck` scripts.
- `tsconfig.json` — Ensure `moduleResolution: "bundler"` or `"node16"`, `strict: true`, `outDir: dist`, `rootDir: src`.
- `.env.example` — Template with all required env vars.
- `src/types.ts` — All shared TypeScript interfaces (FetcherResult, ScoreResponse, FactorScore, GeoPoint, IrishGridPoint).
- `src/coordinates.ts` — `wgs84ToIrishGrid(lat, lon)`, `distanceMetres(a, b)` using proj4.
- `tests/coordinates.test.ts` — Unit tests for coordinate conversion.

### Acceptance Criteria

- `npm install` completes without errors
- `npx tsc --noEmit` passes with zero errors
- `npm test` runs and passes
- `wgs84ToIrishGrid(53.3018, -6.1788)` returns easting ~321000 (±500), northing ~231000 (±500) — Blackrock Dublin
- `wgs84ToIrishGrid(53.3333, -6.2500)` returns easting ~313000 (±500), northing ~234000 (±500) — Dublin city centre
- `distanceMetres({easting: 321000, northing: 231000}, {easting: 309839, northing: 233454})` returns ~11500 (±1000) — Blackrock to Ballyfermot
- TypeScript strict mode is on — no `any` except in intentional casts

### Test Requirements

**Unit tests (tests/coordinates.test.ts):**
- Known conversion: Blackrock (53.3018, -6.1788) → approximately (321000, 231000)
- Known conversion: Dublin city (53.3333, -6.2500) → approximately (313000, 234000)
- Roundtrip: convert WGS84 → Irish Grid → back to WGS84, expect <0.001° error
- Distance: two identical points → 0m
- Distance: Blackrock to Ballyfermot → ~11.5km (11000–12000m)
- Distance is always positive regardless of argument order
- Proj4 takes [lon, lat] order NOT [lat, lon] — test confirms this

### Validation Steps

```bash
cd ~/workspace/vibes/projects/greenscore
npm install
npx tsc --noEmit        # Must pass with 0 errors
npm test                # Must show coordinates.test.ts passing
```

### Implementation Notes

**package.json — exact dependencies:**

```json
{
  "dependencies": {
    "hono": "^4.7.0",
    "@hono/node-server": "^1.13.0",
    "@google/genai": "^1.50.0",
    "proj4": "^2.15.0",
    "tsx": "^4.19.0"
  },
  "devDependencies": {
    "typescript": "^5.7.0",
    "@types/node": "^22.0.0",
    "@types/proj4": "^2.5.5",
    "vitest": "^3.0.0",
    "@vitest/coverage-v8": "^3.0.0"
  },
  "scripts": {
    "start": "tsx src/server.ts",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  }
}
```

**Proj4 EPSG:29903 definition (Irish National Grid):**
```typescript
import proj4 from "proj4";

proj4.defs(
  "EPSG:29903",
  "+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 " +
  "+ellps=mod_airy +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 " +
  "+units=m +no_defs"
);
```

**CRITICAL: proj4 coordinate order is [lon, lat], NOT [lat, lon]:**
```typescript
const [easting, northing] = proj4("EPSG:4326", "EPSG:29903", [lon, lat]);
//                                                               ^^^  ^^^
//                                                               lon first!
```

**Distance formula (Euclidean on Irish Grid — acceptable for Ireland-scale distances):**
```typescript
export function distanceMetres(a: IrishGridPoint, b: IrishGridPoint): number {
  const de = a.easting - b.easting;
  const dn = a.northing - b.northing;
  return Math.sqrt(de * de + dn * dn);
}
```

**src/types.ts — key interfaces:**
```typescript
export interface GeoPoint {
  lat: number;
  lon: number;
  displayName: string;
  county: string;  // from Nominatim address.county e.g. "County Dublin"
}
export interface IrishGridPoint { easting: number; northing: number; }

export interface FetcherResult<T> {
  data: T | null;
  error: string | null;
  mock: boolean;
}

export interface FactorScore {
  name: string;
  weight: number;       // 0-1 (e.g. 0.25)
  rawScore: number | null;  // 0-100 or null if failed
  weightedScore: number | null;
  error: string | null;
}

export interface ScoreResponse {
  address: string;
  displayName: string;
  total: number;
  grade: string;         // A, B, C, D, F
  factors: FactorScore[];
  scoredFactors: 5;        // always 5 — all factors always contribute (using fallbacks when needed)
  availableFactors: 5;      // always 5 — all factors always present
  mock: boolean;
  durationMs: number;
  degraded?: boolean;      // true when any factor used a fallback value
}
```

---

## Bead: greenscore-v2-b2 — Data Fetchers (All 5 Factors)

### Objective
Implement all five data fetchers in `src/fetchers.ts` plus the shared Gemini client in `src/gemini.ts`. Each fetcher hits a real API (or loads from `fixtures/` in MOCK_MODE). All fetchers are independent — one failure must not affect others.

### Dependencies
Bead greenscore-v2-b1 must be complete (types, coordinates, proj4 working).

### Files to Create/Modify

- `src/gemini.ts` — Shared Gemini client (Vertex AI), `extractJSON()` helper, prose fallback parser.
- `src/fetchers.ts` — All 5 fetchers: `geocodeAddress`, `fetchFloodRisk`, `fetchWalkability`, `fetchTransport`, `fetchBer`, `fetchAirQuality`.
- `fixtures/nominatim_blackrock.json` — Real Nominatim response for Blackrock Dublin (from research).
- `fixtures/nominatim_eircode.json` — Nominatim response for Eircode "A94 VP03" (Blackrock area).
- `fixtures/nominatim_invalid.json` — Empty array response for "xyz123invalid" (address not found).
- `fixtures/nominatim_ballinasloe.json` — Multi-result response for Ballinasloe (railway station + town, tests class filtering).
- `fixtures/cfram_fluvial_blackrock.json` — CFRAM fluvial layer (ex_w_h_100) for Blackrock: totalFeatures: 75.
- `fixtures/cfram_coastal_blackrock.json` — CFRAM coastal layer (ex_w_c_100) for Blackrock: totalFeatures: 0.
- `fixtures/cfram_flood_rural_empty.json` — CFRAM fluvial response with totalFeatures: 0 (rural, no flood zone).
- `fixtures/cfram_coastal_rural_empty.json` — CFRAM coastal response with totalFeatures: 0 (rural).
- `fixtures/gemini_walkability_blackrock.json` — Real Gemini Maps walkability response for Blackrock (from research).
- `fixtures/gemini_walkability_prose.json` — Plain text (non-JSON) walkability response to test prose fallback.
- `fixtures/gemini_transport_blackrock.json` — Real Gemini Maps transport response for Blackrock (from research).
- `fixtures/gemini_transport_prose.json` — Plain text (non-JSON) transport response to test prose fallback.
- `fixtures/gemini_ber_blackrock.json` — Real Gemini Search BER response for Blackrock area (from research).
- `fixtures/gemini_ber_fallback.json` — Prose response with no parseable number (tests the pct_a_b_rated = 31 default path).
- `fixtures/epa_stations.json` — Real EPA station list (subset, from research).
- `tests/fetchers.test.ts` — Unit tests for all fetchers in mock mode.

### Acceptance Criteria

- `MOCK_MODE=true npm test` passes all fetcher tests
- `geocodeAddress("Blackrock Dublin")` returns `{ lat: ~53.30, lon: ~-6.18, displayName: "Blackrock...", county: "County Dublin" }`
- `geocodeAddress("xyz123invalid")` returns `FetcherResult` with `error: "address not found"` and `data: null`
- `fetchFloodRisk` with Blackrock Irish Grid coords returns `{ inFloodZone: true, fluvialFeatures: 75, coastalFeatures: 0 }` (mock — two separate fixture files: cfram_fluvial_blackrock.json + cfram_coastal_blackrock.json)
- `fetchFloodRisk` with a rural coord that has 0 features returns `{ inFloodZone: false, fluvialFeatures: 0, coastalFeatures: 0 }`
- `fetchWalkability("Blackrock Dublin")` mock returns object with `supermarkets`, `schools`, `parks` arrays populated
- `fetchTransport("Blackrock Dublin")` mock returns object with `train_stations` array containing at least 1 DART entry
- `fetchBer("County Dublin")` mock returns object with `pct_a_b_rated` as a number
- `fetchAirQuality` with Blackrock Irish Grid returns raw station data: `{ nearestStation: 'Dun Laoghaire', distanceKm: ~3.8, areaClassification: 'Suburban', stationClassification: 'Background' }`
- All fetchers: if `MOCK_MODE=true`, load from fixtures — no real HTTP calls
- All fetchers: if API call throws, return `FetcherResult` with `data: null` and descriptive `error` string

### Test Requirements

**Unit tests (tests/fetchers.test.ts) — run with MOCK_MODE=true:**

1. `geocodeAddress` — valid Irish address → correct lat/lon range
2. `geocodeAddress` — Eircode "A94 VP03" → returns valid coordinates (uses fixtures/nominatim_eircode.json)
3. `geocodeAddress` — "xyz123invalid" → error result, data null (uses fixtures/nominatim_invalid.json)
4. `geocodeAddress` — filters by class="place" or importance (uses fixtures/nominatim_ballinasloe.json, must not return railway station)
5. `fetchFloodRisk` — Blackrock mock → fluvialFeatures: 75, coastalFeatures: 0 (uses cfram_fluvial_blackrock.json + cfram_coastal_blackrock.json)
6. `fetchFloodRisk` — 0-feature response → inFloodZone: false (not an error) (uses cfram_flood_rural_empty.json + cfram_coastal_rural_empty.json)
7. `fetchWalkability` — Blackrock mock → returns all 7 category arrays
8. `fetchWalkability` — handles prose response gracefully (uses fixtures/gemini_walkability_prose.json)
9. `fetchTransport` — Blackrock mock → train_stations has ≥1 DART
10. `fetchTransport` — handles prose response gracefully (uses fixtures/gemini_transport_prose.json)
11. `fetchBer` — returns numeric pct_a_b_rated
12. `fetchAirQuality` — finds nearest station correctly for Blackrock → returns `{ nearestStation: 'Dun Laoghaire', distanceKm: ~3.8, areaClassification: 'Suburban', stationClassification: 'Background' }`
13. `fetchAirQuality` — station >20km → returns raw data with `distanceKm > 20` (scorer maps this to score 80)

### Validation Steps

```bash
npm test -- --reporter verbose tests/fetchers.test.ts
npx tsc --noEmit
```

Expected: all fetcher tests green, zero TypeScript errors.

### Implementation Notes

**1. Geocoding — Nominatim**

```
GET https://nominatim.openstreetmap.org/search
  ?q={address}
  &format=json
  &limit=3
  &addressdetails=1
  &countrycodes=ie

Headers:
  User-Agent: GreenScore/2.0 (contact@alludium.ai)
```

Response: array of results. Pick the one with highest `importance` score, preferring `class === "place"`. If array is empty → `error: "address not found"`.

Real response for Blackrock:
```json
[{
  "place_id": 255860219,
  "lat": "53.3018639",
  "lon": "-6.1788342",
  "class": "place",
  "type": "town",
  "importance": 0.444,
  "display_name": "Blackrock, Dún Laoghaire-Rathdown, County Dublin..."
}]
```

**Gotcha:** lat and lon are STRINGS in the response — parse with `parseFloat()`.

**Gotcha:** Ballinasloe returns railway station as first result. Filter: prefer results where `class === "place"`. If no "place" result, fall back to highest importance.

**Gotcha:** Rate limit is 1 req/sec. For this app (1 call per user request) this is fine. Don't batch.

---

**2. Flood Risk — OPW CFRAM WFS**

```
GET https://www.floodinfo.ie/geoserver/wfs
  ?service=WFS
  &version=2.0.0
  &request=GetFeature
  &typeNames=national_cfram_datasets:ex_w_h_100
  &outputFormat=application/json
  &count=100
  &CQL_FILTER=BBOX(geom,{e-500},{n-500},{e+500},{n+500})
```

Make TWO requests: one for `ex_w_h_100` (fluvial) and one for `ex_w_c_100` (coastal). Can be parallel.
Each request has its own fixture file: `cfram_fluvial_blackrock.json` (75 features) and `cfram_coastal_blackrock.json` (0 features).

BBOX = 1km × 1km box centred on the Irish Grid point: `easting-500, northing-500, easting+500, northing+500`.

Key field in response: `totalFeatures` (top-level). If `totalFeatures > 0` → in flood zone.

**CRITICAL:** 0 features = NOT an error. It means the area has no CFRAM flood zone designation. Score this as BEST score (100).

```typescript
export interface FloodResult {
  inFloodZone: boolean;
  fluvialFeatures: number;
  coastalFeatures: number;
}
```

Real test results (1km BBOX around Blackrock Irish Grid coords 321000, 231000):
- Blackrock fluvial (ex_w_h_100): `totalFeatures: 75` → `fluvialFeatures: 75`
- Blackrock coastal (ex_w_c_100): `totalFeatures: 0` → `coastalFeatures: 0` (Blackrock is sufficiently inland that no coastal flood zones intersect the tight 1km BBOX; the 186-feature count in earlier research was a wider Dublin Bay BBOX)
- Combined: `{ inFloodZone: true, fluvialFeatures: 75, coastalFeatures: 0 }`
- Enniscorthy: `fluvialFeatures: 0, coastalFeatures: 0` → `inFloodZone: false` ✅

---

**3. Walkability — Gemini Maps**

```typescript
// gemini.ts
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.GEMINI_PROJECT ?? "alludiumai-backend",
  location: process.env.GEMINI_LOCATION ?? "global",
});

export async function callGeminiMaps(prompt: string): Promise<string> {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      tools: [{ googleMaps: {} } as any],
      temperature: 0.1,
    },
  });
  return response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}
```

Walkability prompt:
```
For the address "{address}" in Ireland, list all walkable amenities within 1km.
Include supermarkets, schools, parks, pharmacies, cafes/restaurants, healthcare, gyms.
For each category give count and names.
Return ONLY valid JSON (no markdown fences, no prose):
{"supermarkets":[],"schools":[],"parks":[],"pharmacies":[],"cafes_restaurants":[],"healthcare":[],"gyms":[]}
```

**JSON extraction (gemini.ts `extractJSON()`):**
```typescript
export function extractJSON(text: string): unknown | null {
  // Try markdown fence first
  const fenceMatch = text.match(/```(?:json)?\n?([\s\S]*?)\n?```/);
  if (fenceMatch) {
    try { return JSON.parse(fenceMatch[1]); } catch {}
  }
  // Try raw JSON
  const objectMatch = text.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    try { return JSON.parse(objectMatch[0]); } catch {}
  }
  return null;
}
```

Real response for Blackrock:
```json
{
  "supermarkets": ["SuperValu", "Centra Blackrock", "Asian Foods Blackrock"],
  "schools": ["Carysfort National School", "Blackrock College", ...7 total],
  "parks": ["Blackrock Park", "Rockfield Park", "Blackrock Playground", "Carysfort Park Playground"],
  "pharmacies": ["McCabes Pharmacy", "Macken's Pharmacy", "Quigley's", "Pure Pharmacy", "Boots (Frascati)", ...7 total],
  "cafes_restaurants": [...27 named places],
  "healthcare": ["Blackrock Clinic"],
  "gyms": ["First Class Fitness", "Educogym Blackrock", "Elite Gym", ...5 total]
}
```

**IMPORTANT:** Do NOT use Gemini's `walkability_score` field — it's inconsistent. Compute score from category counts.

---

**4. Transport — Gemini Maps**

Transport prompt:
```
For the address "{address}" in Ireland, what public transport options exist within 500m?
List bus routes with route numbers, train/DART stations, Luas stops.
Return ONLY valid JSON (no markdown fences, no prose):
{"bus_routes":[{"route":"","stops":[]}],"train_stations":[{"name":"","type":"","lines":[]}],"luas_stops":[]}
```

Real response for Blackrock:
```json
{
  "bus_routes": [{"route": "Multiple routes available", "stops": ["Blackrock Park, stop 3032", ...]}],
  "train_stations": [
    {"name": "Blackrock", "type": "DART Station", "lines": ["DART Line"]},
    {"name": "Seapoint", "type": "DART Station", "lines": ["DART Line"]},
    {"name": "Booterstown", "type": "DART Station", "lines": ["DART Line"]}
  ],
  "luas_stops": []
}
```

**Prose fallback:** If `extractJSON()` returns null, search the text for keywords:
```typescript
function parseTransportProse(text: string): TransportData {
  return {
    bus_routes: /bus|route/i.test(text) ? [{ route: "detected", stops: [] }] : [],
    train_stations: /dart|train|rail/i.test(text) ? [{ name: "detected", type: "train", lines: [] }] : [],
    luas_stops: /luas/i.test(text) ? ["detected"] : [],
  };
}
```

**Bus route numbers are unreliable** — Gemini returns "Multiple routes available" instead of "46A, 7, 7B". Treat bus as binary (present/absent), not by count.

---

**5. BER/Energy — Gemini Search**

```typescript
export async function callGeminiSearch(prompt: string): Promise<string> {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      tools: [{ googleSearch: {} } as any],
      temperature: 0.1,
    },
  });
  return response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}
```

BER prompt:
```
What percentage of homes in {county}, Ireland are rated A or B on the BER scale?
Use the most recent SEAI or CSO data available.
Return ONLY valid JSON (no markdown fences, no prose):
{"area":"","avg_ber_rating":"","pct_a_b_rated":0,"data_notes":""}
```

Where `{county}` is extracted from Nominatim's `address.county` field (e.g. "County Dublin", "County Kerry").

**BER extraction rule (deterministic):**
1. Attempt `extractJSON()` on the Gemini response — if it returns a valid object with numeric `pct_a_b_rated`, use it.
2. If JSON extraction fails, extract the first number matching `/^(\d+)%|\b(\d+)%/` from the response text → use as `pct_a_b_rated`.
3. If no number found, use national default: `pct_a_b_rated = 31` (national average per SEAI Q2 2025).

BER scoring terminology:
- `pct_a_b_rated` = the raw percentage from Gemini (e.g. 32 = 32% A/B rated) — **internal only, never exposed in API response**
- `rawScore` (in the API response) = the **mapped 0-100 sustainability score** produced by applying tiers to `pct_a_b_rated`
  - ≥50% → rawScore 90, 30–49% → rawScore 70, 15–29% → rawScore 55, <15% → rawScore 40
- Example (Blackrock): Gemini returns `pct_a_b_rated: 32` → 30-49% tier → `rawScore: 70` → `weightedScore: 70×0.25 = 17.5`

Real data retrieved:
- National: avg C2, pct_a_b_rated ~31
- Dublin County: pct_a_b_rated ~42 (26% A + 16% B)
- Dublin 18: pct_a_b_rated ~58 (42% A)

Fallback if Gemini fails entirely: `{ pct_a_b_rated: 31, avg_ber_rating: "C2" }` (national average).

---

**6. Air Quality — EPA WFS**

```
GET https://gis.epa.ie/geoserver/EPA/ows
  ?service=WFS
  &version=2.0.0
  &request=GetFeature
  &typeNames=EPA:AIR_MonitoringSites
  &outputFormat=application/json
  &count=200
  &CQL_FILTER=Monitoring_Type='Current+Monitoring+Site'
```

Response: 74 stations with Irish Grid coords in `properties.Easting` and `properties.Northing` (also in geometry).

**Strategy:** Cache the full station list in memory (it doesn't change). On each request, find the nearest station using `distanceMetres()`.

Station properties used:
- `Station_Name`
- `Station_Code`
- `Area_Classification` — "Urban", "Suburban", "Rural"
- `Station_Classification` — "Background", "Urban", "Rural"
- `Parameter_1` — pollutants measured (e.g., "PM10, PM2.5")

Key stations (for fixture and tests):
```
Dun Laoghaire D13: Easting 324629, Northing 227787, Suburban, Background
Rathmines D8:      Easting 315519, Northing 231570, Urban, Background
Ballyfermot D1:    Easting 309839, Northing 233454, Urban, Background
Enniscorthy WX3:   Easting 297138, Northing 139702, Suburban, Background
Tralee KY3:        Easting 84133,  Northing 114129, Urban, Background
```

For Blackrock (321000, 231000), nearest station should be Dun Laoghaire D13 (~3.8km away).

---

**Fixture files** must reflect real API response shapes exactly (derived from api-deep-dive.md above). They are used in MOCK_MODE and must produce deterministic test results.

---

## Bead: greenscore-v2-b3 — Scoring Engine

### Objective
Implement `src/scoring.ts` — the pure function that takes fetcher results and produces a final GreenScore. No I/O, no API calls — pure transformation logic, fully unit-tested.

### Dependencies
Bead greenscore-v2-b1 (types). Does NOT need fetchers working.

### Files to Create/Modify

- `src/scoring.ts` — `computeScore(inputs)` function plus individual factor scorers.
- `tests/scoring.test.ts` — Comprehensive unit tests covering all scoring rules and edge cases.

### Acceptance Criteria

- `computeScore` with Blackrock mock inputs returns `total: 72`, `grade: "B"` (grade B = 65–79)
  - BER rawScore=70 (pct_a_b_rated=32 → 30-49% tier), Flood rawScore=40, Walkability rawScore=91, Transport rawScore=80, Air rawScore=75
  - Breakdown: 70×0.25=17.5, 40×0.20=8.0, 91×0.25=22.75, 80×0.20=16.0, 75×0.10=7.5 → total 71.75 → Math.round=72
- `computeScore` with all null inputs → uses all fallback scores, returns `{ total, grade, scoredFactors: 5, degraded: true }` (no error, no 503)
- `computeScore` with any null factor → uses per-factor fallback score, `scoredFactors: 5`, `degraded: true`. Weights are NEVER renormalised.
- Flood: 0 features → score 100 (no flood zone = best score)
- Flood: fluvial features > 0 → score 40; coastal > 0 → score 60; both > 0 → score 20
- BER: `pct_a_b_rated >= 50` → score 90; 30–49 → 70; 15–29 → 55; <15 → 40; null → 70 (pct_a_b_rated = 31 default → 30–49% tier)
- Walkability: 7/7 categories with results → ~72 (no bonuses); 7+4 bonuses → 91; 0/7 → 5
- Transport: DART/rail present → base 70 (+bus bonus up to 20 → max 90); specific bus only → 20; generic bus only → 10; nothing → 0
- AirQuality: station ≤5km + Rural classification → 90; station >20km → 80; null → 70
- Grade thresholds: A≥80, B≥65, C≥50, D≥35, F<35
- All math uses floating point, final `total` is `Math.round()`

### Test Requirements

**Unit tests (tests/scoring.test.ts):**

1. Score all factors → total in expected range
2. One null factor → uses fallback score for that factor, scoredFactors: 5, degraded: true
3. ALL data sources null → still returns a score using all fallbacks, degraded: true, scoredFactors: 5 (NOT 503)
4. Flood: 0 features → 100
5. Flood: fluvial only → 40
6. Flood: coastal only → 60
7. Flood: both → 20
8. Flood: null (API error) → contributes null to weighted sum
9. BER: pct_a_b_rated = 55 → 90
10. BER: pct_a_b_rated = 35 → 70
11. BER: pct_a_b_rated = 20 → 55
12. BER: pct_a_b_rated = 10 → 40
13. BER: null → 70 (pct_a_b_rated = 31 national default → 30–49% tier → 70)
14. Walkability: 7 categories filled → ≥90
15. Walkability: 3 categories filled → ~34
16. Walkability: 0 categories → 10
17. Transport: 1 DART station only → 70
18. Transport: specific bus routes only (no train) → 20
19. Transport: empty arrays → 0
20. AirQuality scorer: raw data `{ distanceKm: 3, areaClassification: 'Suburban' }` → score 75
21. AirQuality: distance 25km → 80
22. AirQuality: null → 70
23. Grade: 80 → A, 79 → B, 65 → B, 64 → C, 50 → C, 49 → D, 35 → D, 34 → F, 20 → F, 19 → F
    (Grade bands: A≥80, B≥65, C≥50, D≥35, F<35 — no E grade)
24. Fallback-on-null: if a factor is null, it uses its fallback rawScore (BER→70, AirQuality→70, Walkability→50, Transport→0, Flood→70). Weights are never renormalised. scoredFactors always = 5.

### Validation Steps

```bash
npm test -- --reporter verbose tests/scoring.test.ts
npx tsc --noEmit
```

### Implementation Notes

**Fallback-on-null (weights are fixed, never renormalised):**
```typescript
const WEIGHTS = { ber: 0.25, flood: 0.20, walkability: 0.25, transport: 0.20, airQuality: 0.10 };
const FALLBACKS = { ber: 70, flood: 70, walkability: 50, transport: 0, airQuality: 70 };

// When a fetcher returns null, substitute the fallback rawScore.
// Weights are always fixed — do NOT renormalise.
```

**Walkability scoring from category counts:**
```typescript
function scoreWalkability(data: WalkabilityData | null): number {
  if (!data) return 50; // null → neutral, caller decides
  const categories = ["supermarkets", "schools", "parks", "pharmacies", "cafes_restaurants", "healthcare", "gyms"];
  let points = 0;
  for (const cat of categories) {
    const arr = (data as any)[cat] ?? [];
    if (arr.length >= 1) points += 1;
    if (arr.length >= 5) points += 0.5; // bonus
  }
  // points: 0 → 5, 3 → 34, 7 → 72, 9 (7 cats + 4 bonuses) → 91
  const max = 7 + 7 * 0.5; // = 10.5
  return Math.min(100, Math.round((points / max) * 100 + 5));
}
```

**Transport scoring (concrete thresholds):**
```typescript
function scoreTransport(data: TransportData | null): number | null {
  if (!data) return null; // let caller handle as null
  const hasTrain = data.train_stations.some(s =>
    /dart|luas|rail|commuter/i.test(s.type + " " + s.lines.join(" "))
  );
  const hasGenericBus = data.bus_routes.length > 0 &&
    data.bus_routes.every(r => /multiple routes available/i.test(r.route));
  const hasSpecificBus = data.bus_routes.some(r => !/multiple routes available/i.test(r.route));

  if (hasTrain) {
    // Base 70 for DART/Luas/rail; +20 for specific bus routes, +10 for generic bus
    const busBonus = hasSpecificBus ? 20 : hasGenericBus ? 10 : 0;
    return Math.min(100, 70 + busBonus);
  }
  // No train
  if (hasSpecificBus) return 20;
  if (hasGenericBus) return 10;
  return 0; // no train, no bus
}
```

---

## Bead: greenscore-v2-b4 — Server + API + UI

### Objective
Implement `src/server.ts` (Hono HTTP server), the `GET /api/score/:address` endpoint that orchestrates geocoding → parallel fetchers → scoring → response, and `public/index.html` as a dark-themed single-page UI that calls the real API.

### Dependencies
Beads greenscore-v2-b1, greenscore-v2-b2, greenscore-v2-b3 must be complete.

### Files to Create/Modify

- `src/server.ts` — Hono server with two routes: `GET /` and `GET /api/score/:address`
- `public/index.html` — Dark UI: address search input, loading state, animated score gauge, factor breakdown cards
- `tests/server.test.ts` — Hono route integration tests using mock mode

### Acceptance Criteria

- `MOCK_MODE=true npx tsx src/server.ts` starts without errors on port 3333
- `curl "http://localhost:3333/api/score/Blackrock%20Dublin"` returns valid JSON with `total`, `grade`, `factors` array
- `curl "http://localhost:3333/api/score/xyz123invalid"` returns HTTP 400 with `{ error: "address not found" }`
- `curl "http://localhost:3333/"` returns HTML page (200)
- Response includes `mock: true` when MOCK_MODE=true, `mock: false` in real mode
- Response includes `durationMs` field
- Response includes `scoredFactors` and `availableFactors` fields
- Factor array has exactly 5 entries, each with `name`, `weight`, `rawScore`, `weightedScore`, `error`
- `npm test` passes server tests
- `GET /` returns HTML page (200) with content-type text/html
- Search form submits to `/api/score/:address`
- Result page displays total score, grade, and 5 factor cards
- Error state shows when API returns an error (e.g. address not found)
- Factor cards show green/amber/red colour coding based on score

### Test Requirements

**Integration tests (tests/server.test.ts) — use MOCK_MODE=true:**

```typescript
import { testClient } from "hono/testing"; // or use fetch against started server
```

1. `GET /api/score/Blackrock%20Dublin` → 200, JSON with total 65–85
2. `GET /api/score/xyz123invalid` → 400, `{ error: "address not found" }`
3. Response has all required fields: `address`, `total`, `grade`, `factors`, `mock`, `durationMs`, `scoredFactors`, `availableFactors`
4. `factors` array length === 5
5. Each factor has `name`, `weight`, `rawScore`, `weightedScore`
6. Sum of `weightedScore` values ≈ `total` (floating point tolerance ±1)
7. `GET /` returns 200 and HTML content-type
8. `mock: true` when MOCK_MODE=true

### Validation Steps

```bash
npm test -- --reporter verbose tests/server.test.ts
npx tsc --noEmit

# Real validation:
MOCK_MODE=true npx tsx src/server.ts &
curl -s "http://localhost:3333/api/score/Blackrock%20Dublin" | jq .
curl -s "http://localhost:3333/api/score/xyz123invalid"
# Open http://localhost:3333 in browser, enter "Blackrock Dublin", verify score appears
```

Expected JSON output (mock mode):
```json
{
  "address": "Blackrock Dublin",
  "displayName": "Blackrock, Dún Laoghaire-Rathdown, County Dublin...",
  "total": 72,
  "grade": "B",
  "factors": [
    { "name": "BER / Energy", "weight": 0.25, "rawScore": 70, "weightedScore": 17.5, "error": null },
    { "name": "Flood Risk", "weight": 0.20, "rawScore": 40, "weightedScore": 8.0, "error": null },
    { "name": "Walkability", "weight": 0.25, "rawScore": 91, "weightedScore": 22.75, "error": null },
    { "name": "Public Transport", "weight": 0.20, "rawScore": 80, "weightedScore": 16.0, "error": null },
    { "name": "Air Quality", "weight": 0.10, "rawScore": 75, "weightedScore": 7.5, "error": null }
  ],
  "scoredFactors": 5,
  "availableFactors": 5,
  "mock": true,
  "durationMs": 142
}
```

Note: total 72 → grade "B" (grade B = 65–79). BER: pct_a_b_rated=32 → 30-49% tier → rawScore=70. Flood: 75 fluvial features → inFloodZone: true → rawScore=40. Walkability: 7/7 categories, ~4 with 5+ → points≈9 → 9/10.5×100+5≈91. Transport: DART + generic bus = 70+10=80. Air: Suburban ~3.8km → 75. Total: 17.5+8.0+22.75+16.0+7.5=71.75 → Math.round=72.

### Implementation Notes

**Server orchestration pattern:**
```typescript
app.get("/api/score/:address", async (c) => {
  const start = Date.now();
  const address = decodeURIComponent(c.req.param("address"));
  
  // Step 1: Geocode
  const geo = await geocodeAddress(address);
  if (!geo.data) {
    return c.json({ error: geo.error ?? "address not found" }, 400);
  }
  
  const { lat, lon, displayName, county } = geo.data;
  const { easting, northing } = wgs84ToIrishGrid(lat, lon);
  
  // Step 2: Parallel fetch
  const [flood, walkability, transport, ber, airQuality] = await Promise.allSettled([
    fetchFloodRisk(easting, northing),
    fetchWalkability(address),
    fetchTransport(address),
    fetchBer(county),  // uses geocode.county from Nominatim, e.g. "County Dublin"
    fetchAirQuality(easting, northing),
  ]);
  
  // Step 3: Score
  const result = computeScore({
    flood: settled(flood),
    walkability: settled(walkability),
    transport: settled(transport),
    ber: settled(ber),
    airQuality: settled(airQuality),
    address,
    displayName,
    durationMs: Date.now() - start,
  });
  
  return c.json(result);
});
```

**UI design direction:**
- Dark background (#0d1117 or similar), premium environmental feel
- Large animated SVG score gauge (0–100, colour-coded: green≥70, amber 40–69, red<40)
- 5 factor cards below the gauge: each shows factor name, raw score as a bar, weighted contribution
- Clean sans-serif font, bold editorial style
- Loading spinner while request is in flight
- Error state: "Could not find address" with retry option

---

## Bead: greenscore-v2-b5 — Polish, Edge Cases, Real Mode Validation

### Objective
Harden the app for real-world use: input validation, rate limiting, rural address handling, Gemini prose fallbacks, environment variable checking, and full real-API end-to-end test. This bead confirms the app works with live data, not just fixtures.

### Dependencies
All previous beads must be complete and tests passing.

### Files to Create/Modify

- `src/server.ts` — Add input validation, rate limiting middleware, error boundaries
- `src/fetchers.ts` — Improve Gemini prose fallbacks, add request timeout, improve rural handling
- `src/gemini.ts` — Add retry logic for transient Gemini errors (max 2 retries with 1s delay)
- `README.md` — Update with real API instructions and validation steps
- `AGENTS.md` — Add operational notes for real-mode configuration

### Acceptance Criteria

- `GET /api/score/` (no param) → 404 (Hono route simply doesn't match — not a crash)
- `GET /api/score/%20` or empty/whitespace param → 400 `{ error: "address required" }` (not a crash)
- Very long address (>500 chars) → 400 with error "address too long"
- Special characters in address → properly URL-decoded and handled
- Rate limiting: >10 requests/second → 429 Too Many Requests
- Gemini timeout: if Gemini doesn't respond in 10s → fetcher returns null, other factors still scored
**Automated acceptance (part of `npm test` — always runs in MOCK_MODE=true):**
- Missing param (`GET /api/score/`) → 404 (Hono route doesn't match)
- Whitespace param (`GET /api/score/%20`) → 400 `{ error: "address required" }`
- Oversized address (501 chars) → 400
- Address with Unicode → properly decoded
- Gemini timeout simulation → returns null FetcherResult, doesn't throw
- Gemini returning non-JSON prose → extractJSON returns null, prose fallback runs

**Manual real-mode validation (NOT part of `npm test` — requires `GOOGLE_APPLICATION_CREDENTIALS`):**
- These steps are for a human to run after credentials are configured
- `GOOGLE_APPLICATION_CREDENTIALS` is documented in `.env.example` but is NOT required for the build or `npm test` to succeed
```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/gcp-keys/vertexai.json
MOCK_MODE=false npx tsx src/server.ts &

curl -s "http://localhost:3333/api/score/Blackrock%20Dublin" | jq '{total, grade, mock, scoredFactors}'
# Expected: { total: 40-95, grade: A/B/C, mock: false, scoredFactors: 5 }

curl -s "http://localhost:3333/api/score/Enniscorthy%20Wexford" | jq '.factors[] | select(.name == "Flood Risk")'
# Expected: rawScore: 100 (0 CFRAM features = no flood zone)

curl -s "http://localhost:3333/api/score/Dingle%20Kerry" | jq '{total, grade, mock}'
# Expected: total varies (rural = lower walkability, lower transport, good air quality)

curl -s "http://localhost:3333/api/score/A94%20VP03" | jq '{total, grade, mock}'
# Expected: 200 (Eircode geocoding works)
```
- `npm test` still passes (no regressions)
- `npx tsc --noEmit` passes

### Test Requirements

**Automated tests (add to existing test files — all run in MOCK_MODE=true):**

Add to tests/server.test.ts:
1. `GET /api/score/%20` (whitespace) → 400 `{ error: "address required" }` (route matches, param is whitespace-only)
2. Oversized address (501 chars) → 400
3. Address with Unicode → properly decoded

Add to tests/fetchers.test.ts:
1. Gemini timeout simulation → returns null FetcherResult, doesn't throw
2. Gemini returning non-JSON prose → extractJSON returns null, prose fallback runs

**Real-mode validation (MANUAL — not part of `npm test`):**
See Acceptance Criteria above for manual curl commands.

### Validation Steps

```bash
# Automated tests (always pass in MOCK_MODE=true, no credentials needed)
npm test
npm run typecheck

# Real-mode manual validation (requires GOOGLE_APPLICATION_CREDENTIALS)
# See manual commands in Acceptance Criteria above
```

### Implementation Notes

**Gemini retry with timeout:**
```typescript
async function callWithTimeout<T>(fn: () => Promise<T>, timeoutMs: number): Promise<T> {
  return Promise.race([
    fn(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs))
  ]);
}
```

**Input validation in server.ts:**
```typescript
app.get("/api/score/:address", async (c) => {
  const raw = c.req.param("address");
  const address = decodeURIComponent(raw).trim();
  // Note: GET /api/score/ (no param) never reaches here — Hono routing returns 404
  // Note: GET /api/score/%20 (whitespace-only) is caught here → 400
  if (!address) return c.json({ error: "address required" }, 400);
  if (address.length > 500) return c.json({ error: "address too long" }, 400);
  // ...
});
```

**Rate limiting (simple in-memory):**
```typescript
const requestCounts = new Map<string, { count: number; resetAt: number }>();

function rateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = requestCounts.get(ip) ?? { count: 0, resetAt: now + 1000 };
  if (now > entry.resetAt) { entry.count = 0; entry.resetAt = now + 1000; }
  entry.count++;
  requestCounts.set(ip, entry);
  return entry.count <= 10; // 10 req/sec per IP
}
```

**Rural address handling:**
- Nominatim may return only county-level precision for townlands — this is fine, use whatever coordinates come back
- CFRAM returning 0 features is expected and correct for rural areas → score 100
- EPA station >20km away for rural areas → score 80 (assumed clean rural air)
- Gemini Maps for rural areas may have sparse data — this is reflected in lower walkability/transport scores, which is accurate

**Environment check on startup:**
```typescript
if (!process.env.MOCK_MODE || process.env.MOCK_MODE !== "true") {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error("WARNING: GOOGLE_APPLICATION_CREDENTIALS not set. Gemini calls will fail.");
    console.error("Set MOCK_MODE=true to use fixture data instead.");
  }
}
```
