# AGENTS.md — GreenScore v2 Build Instructions

This file is for autonomous AI agents (Codex, Claude Code) building GreenScore v2.

**v2 uses REAL data from live APIs.** No mock-only operation. MOCK_MODE exists for testing during build only.

---

## What You're Building

GreenScore v2 — A 0–100 sustainability score for any Irish address or Eircode, combining 5 real data sources:
1. OPW CFRAM — flood risk polygons (WFS)
2. Gemini Maps grounding — walkability (named amenities)
3. Gemini Maps grounding — public transport (DART/Luas/bus)
4. Gemini Search grounding — BER/energy area statistics
5. EPA WFS — air quality monitoring stations

**No database. No auth. No deployment. Local Hono server, real API calls.**

---

## Before You Start

1. Read `PLAN.md` — product definition, architecture, all tech decisions
2. Read `BEADS.md` — your build phases (beads greenscore-v2-b1 through b5)
3. Note the phase order in BEADS.md and build in sequence

---

## Phase Order

| Bead | Title | Depends On |
|------|-------|------------|
| `greenscore-v2-b1` | Project setup + coordinate conversion | None |
| `greenscore-v2-b2` | Data fetchers (all 5 factors) | b1 |
| `greenscore-v2-b3` | Scoring engine | b1 |
| `greenscore-v2-b4` | Server + API + UI | b1, b2, b3 |
| `greenscore-v2-b5` | Polish + real mode validation | b1–b4 |

---

## Quick Start (After Build)

```bash
npm install
cp .env.example .env

# Development (mock data, no API keys needed)
MOCK_MODE=true npx tsx src/server.ts
# → http://localhost:3333

# Production (real APIs)
# Ensure GOOGLE_APPLICATION_CREDENTIALS is set
npx tsx src/server.ts
```

---

## Project Structure

```
src/
  server.ts       — Hono server: GET / + GET /api/score/:address
  scoring.ts      — computeScore(): fetcher results → { total, grade, factors }
  fetchers.ts     — All 5 data fetchers + MOCK_MODE support
  gemini.ts       — Shared Gemini client + extractJSON() + prose fallback
  coordinates.ts  — wgs84ToIrishGrid(), distanceMetres() via proj4
  types.ts        — Shared TypeScript interfaces

public/
  index.html      — Dark-theme UI: address search + score gauge + factor cards

fixtures/
  nominatim_blackrock.json
  nominatim_eircode.json
  nominatim_invalid.json
  nominatim_ballinasloe.json
  cfram_fluvial_blackrock.json      (fluvial layer, 75 features)
  cfram_coastal_blackrock.json      (coastal layer, 0 features)
  cfram_flood_rural_empty.json
  cfram_coastal_rural_empty.json
  gemini_walkability_blackrock.json
  gemini_walkability_prose.json
  gemini_transport_blackrock.json
  gemini_transport_prose.json
  gemini_ber_blackrock.json
  gemini_ber_fallback.json      (prose response with no parseable number — tests pct_a_b_rated = 31 default path)
  epa_stations.json

tests/
  coordinates.test.ts
  fetchers.test.ts
  scoring.test.ts
  server.test.ts
```

---

## Scoring Algorithm

```
GreenScore = (BER × 0.25) + (Flood × 0.20) + (Walkability × 0.25) + (Transport × 0.20) + (AirQuality × 0.10)
```

If a factor's API fails, its weight is redistributed to the remaining factors (graceful degradation).

---

## Tech Stack

- **TypeScript** via `tsx` (no build step)
- **Hono** + `@hono/node-server` for HTTP
- **@google/genai v1.50.0** with Vertex AI backend
- **proj4** for WGS84 → Irish National Grid (EPSG:29903) coordinate conversion
- **Vitest** for tests
- **No database, no ORM, no auth, no deployment**

---

## Critical API Details

### Geocoding — Nominatim

```
GET https://nominatim.openstreetmap.org/search
  ?q={address}&format=json&limit=3&addressdetails=1&countrycodes=ie
Header: User-Agent: GreenScore/2.0 (contact@alludium.ai)
```

- Returns WGS84 lat/lon as **strings** — use `parseFloat()`
- Filter results: prefer `class === "place"` over `class === "railway"` (Ballinasloe gotcha)
- Empty array = "address not found" → return HTTP 400
- Rate limit: 1 req/sec (fine for per-user requests)

### Flood Risk — OPW CFRAM WFS

```
GET https://www.floodinfo.ie/geoserver/wfs
  ?service=WFS&version=2.0.0&request=GetFeature
  &typeNames=national_cfram_datasets:ex_w_h_100
  &outputFormat=application/json&count=100
  &CQL_FILTER=BBOX(geom,{e-500},{n-500},{e+500},{n+500})
```

- Coordinates MUST be Irish National Grid (EPSG:29903), NOT WGS84
- Query BOTH `ex_w_h_100` (fluvial) and `ex_w_c_100` (coastal) — these are TWO separate requests, each has its own fixture file
- Blackrock fixture: `cfram_fluvial_blackrock.json` (75 features), `cfram_coastal_blackrock.json` (0 features)
- **0 features = NOT an error** = no flood zone → score 100
- `totalFeatures` in response is the count to check

### Walkability + Transport — Gemini Maps

```typescript
tools: [{ googleMaps: {} } as any]  // type cast required
model: "gemini-2.5-flash"
Auth: GOOGLE_APPLICATION_CREDENTIALS (Vertex AI service account)
```

- Always use `extractJSON()` helper — responses often come wrapped in markdown fences
- **NEVER use Gemini's built-in walkability_score** — compute from category counts instead
- **Bus route numbers are unreliable** — treat bus as binary (present/absent)
- Galway-style prose responses: use keyword fallback parser in `gemini.ts`

### BER / Energy — Gemini Search

```typescript
tools: [{ googleSearch: {} } as any]
```

- No per-address SEAI BER API exists (it's an ASP.NET web form)
- Use Gemini Search for area-level statistics (county from Nominatim `address.county` field)
- BER extraction rule: try `extractJSON()` first → if fails, extract first `/\b(\d+)%/` match from text → if none, use default 31
- BER scoring: `pct_a_b_rated` = raw % from Gemini (internal only). `rawScore` in the API response = mapped 0-100 sustainability score (e.g. pct_a_b_rated=32 → 30-49% tier → rawScore=70). The word "rawScore" in API responses ONLY refers to this mapped 0-100 value, never to pct_a_b_rated directly.
- Fallback: national average C2, pct_a_b_rated = 31 → 30-49% tier → rawScore = 70

### Air Quality — EPA WFS

```
GET https://gis.epa.ie/geoserver/EPA/ows
  ?service=WFS&version=2.0.0&request=GetFeature
  &typeNames=EPA:AIR_MonitoringSites
  &outputFormat=application/json&count=200
  &CQL_FILTER=Monitoring_Type='Current+Monitoring+Site'
```

- 74 active stations, coordinates in Irish National Grid
- Cache the full station list in memory (call once on startup)
- Find nearest station with `distanceMetres()` from `coordinates.ts`
- Station >20km from address → assume rural/clean → score 80

---

## Coordinate System

**This is the most common source of bugs.**

- Nominatim returns: WGS84 lat/lon decimal degrees
- OPW CFRAM uses: Irish National Grid EPSG:29903 (Easting/Northing metres)
- EPA stations use: Irish National Grid EPSG:29903

**Always convert before querying OPW or EPA:**
```typescript
const { easting, northing } = wgs84ToIrishGrid(lat, lon);
```

proj4 takes `[lon, lat]` order (longitude first) — not `[lat, lon]`. This is a common gotcha.

**Reference points:**
- Blackrock Dublin: lat 53.3018, lon -6.1788 → Easting ~321000, Northing ~231000
- Dublin city: lat 53.3333, lon -6.2500 → Easting ~313000, Northing ~234000

---

## Environment Variables

```bash
MOCK_MODE=false                                        # true = use fixtures
GOOGLE_APPLICATION_CREDENTIALS=~/gcp-keys/vertexai.json  # Vertex AI service account
GEMINI_PROJECT=alludiumai-backend                      # GCP project ID
GEMINI_LOCATION=global                                 # Vertex AI location
PORT=3333                                              # Server port
```

---

## Error Handling Policy

- If a factor's API fails: EXCLUDE it from scoring, renormalise remaining weights to sum to 1.0
- If SOME factors fail: include `degraded: true` + `scoredFactors: N` in response (`degraded` is a boolean field on ScoreResponse, set to true whenever scoredFactors < availableFactors)
- If ALL factors fail: return HTTP 503 with `{ error: "all data sources unavailable" }`
- There is NO "all null = score 0" path — all-null always maps to HTTP 503
- If geocoding fails: HTTP 400 with `{ error: "address not found" }`
- `GET /api/score/` (no param) → 404 (Hono route doesn't match — never reaches handler)
- `GET /api/score/%20` (whitespace param) → 400 `{ error: "address required" }` (handler trims and checks)

---

## Test & Typecheck

```bash
npm test              # Vitest — all tests must pass before each bead is complete
npm run typecheck     # tsc --noEmit — zero errors required
```

---

## Definition of Done (Every Bead)

A bead is complete when ALL of these are true:
1. ✅ Implementation complete per bead spec in BEADS.md
2. ✅ Tests added/updated and passing (`npm test`)
3. ✅ TypeScript clean (`npm run typecheck`)
4. ✅ Browser validated (for user-facing beads b4, b5)
5. ✅ No `any` types except documented intentional casts in gemini.ts

---

## Red Lines

- Do NOT add a database, auth, payments, or deployment config
- Do NOT hardcode API keys — use `process.env`
- Do NOT use `rm -rf` — use `trash` for deletions
- Do NOT call real APIs during unit tests — use `MOCK_MODE=true` in tests
- Do NOT ignore TypeScript errors — fix them

---

## Landing the Plane (Session Completion)

Before ending any session:
```bash
npm test                   # All tests passing
npm run typecheck          # Zero TypeScript errors
# If git remote is configured:
git pull --rebase && git push
```
