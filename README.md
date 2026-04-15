# GreenScore — Ireland Property Sustainability Rating

> A 0–100 sustainability score for any Irish address or Eircode, powered by real public data sources.

**Status:** v2 — Real data mode  
**Stack:** Hono + @google/genai + TypeScript + proj4  
**Scope:** Local server. No database, no auth, no deployment.

---

## What It Does

Enter any Irish address or Eircode. GreenScore geocodes it via OpenStreetMap (Nominatim), queries five real Irish public data sources in parallel, and returns a 0–100 sustainability score with a per-factor breakdown. Mock mode is near-instant; live grounded mode is slower because Gemini Maps/Search calls can take 20-35 seconds.

---

## Quick Start

```bash
# Install dependencies
npm install

# Copy env file and configure
cp .env.example .env
# Edit .env — set GOOGLE_APPLICATION_CREDENTIALS for real Gemini calls
# Or use MOCK_MODE=true for development (no API keys needed)

# Run the test suite
npm test

# Run with mock data (no API keys needed)
MOCK_MODE=true npx tsx src/server.ts

# Run with real APIs
npx tsx src/server.ts

# Open browser → http://localhost:3333
```

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Web UI — address search + animated score gauge + factor breakdown |
| `GET` | `/api/score/:address` | JSON score for any Irish address or Eircode |

### Example Response

```
GET /api/score/Blackrock%20Dublin
```

```json
{
  "address": "Blackrock Dublin",
  "displayName": "Blackrock, Dún Laoghaire-Rathdown, County Dublin, Leinster, Ireland",
  "total": 72,
  "grade": "B",
  "factors": [
    { "name": "BER / Energy",      "weight": 0.25, "rawScore": 70, "weightedScore": 17.5, "error": null },
    { "name": "Flood Risk",        "weight": 0.20, "rawScore": 40, "weightedScore": 8.0,  "error": null },
    { "name": "Walkability",       "weight": 0.25, "rawScore": 91, "weightedScore": 22.75,"error": null },
    { "name": "Public Transport",  "weight": 0.20, "rawScore": 80,"weightedScore": 16.0, "error": null },
    { "name": "Air Quality",       "weight": 0.10, "rawScore": 75, "weightedScore": 7.5,  "error": null }
  ],
  "scoredFactors": 5,
  "availableFactors": 5,
  "mock": false,
  "durationMs": 2341
}
```

Note: total 72 = grade B (A requires ≥ 80). BER: pct_a_b_rated=32 → 30-49% tier → rawScore=70. Flood: 75 CFRAM fluvial features (inFloodZone: true) so flood rawScore is 40. Walkability: 7/7 categories, ~4 with 5+ → points≈9 → 9/10.5×100+5≈91. Transport: DART + generic bus = 70+10=80. Air: Suburban ~3.8km → 75. Total: 17.5+8.0+22.75+16.0+7.5=71.75 → Math.round=72.

---

## Scoring Algorithm

```
GreenScore = (BER × 0.25) + (Flood × 0.20) + (Walkability × 0.25) + (Transport × 0.20) + (AirQuality × 0.10)
```

If any single API fails, GreenScore uses that factor's fallback score and keeps the original weights fixed. Responses that needed fallbacks include `degraded: true`.

### Factors & Data Sources

| Factor | Weight | Real Data Source | Notes |
|--------|--------|-----------------|-------|
| BER / Energy | 25% | Gemini Search grounding → SEAI/CSO statistics | No per-address API exists. Uses area-level BER distribution. |
| Flood Risk | 20% | OPW CFRAM WFS (floodinfo.ie) | Exact flood zone polygons in Irish National Grid. 0 features = no flood zone = score 100. |
| Walkability | 25% | Gemini Maps grounding | Named amenities within 1km. Score computed from category count, NOT Gemini's walkability_score. |
| Public Transport | 20% | Gemini Maps grounding | DART/Luas/bus detection. DART station = high score. |
| Air Quality | 10% | EPA GIS WFS (74 monitoring stations) | Nearest station classification + distance proxy. |

### Score Bands

| Grade | Score |
|-------|-------|
| A | 80–100 |
| B | 65–79 |
| C | 50–64 |
| D | 35–49 |
| F | 0–34 |

---

## Real APIs Used

### 1. Nominatim (OpenStreetMap)
- **URL:** `https://nominatim.openstreetmap.org/search`
- **Auth:** None (User-Agent header required)
- **Use:** Geocoding — address → lat/lon
- **Coverage:** All of Ireland, including Eircodes, towns, suburbs

### 2. OPW CFRAM (Catchment Flood Risk Assessment and Management)
- **URL:** `https://www.floodinfo.ie/geoserver/wfs`
- **Auth:** None (public WFS)
- **Use:** Flood zone polygons — checks if address is in a designated flood zone
- **Coverage:** Ireland's designated Flood Risk Areas. Many rural areas have no data (= no flood risk).
- **Layers:** `ex_w_h_100` (fluvial 1% AEP), `ex_w_c_100` (coastal 1% AEP)
- **Coordinate system:** Irish National Grid (EPSG:29903) — requires WGS84 → Irish Grid conversion

### 3. Gemini Maps Grounding (via Vertex AI)
- **Model:** `gemini-2.5-flash` with `googleMaps` tool
- **Auth:** GCP service account (GOOGLE_APPLICATION_CREDENTIALS)
- **Use (walkability):** Named amenities within 1km — supermarkets, schools, parks, pharmacies, cafes, healthcare, gyms
- **Use (transport):** DART/Luas stations and bus routes within 500m

### 4. Gemini Search Grounding (via Vertex AI)
- **Model:** `gemini-2.5-flash` with `googleSearch` tool
- **Auth:** GCP service account
- **Use:** Area-level BER statistics — % of A/B rated homes by county/routing key
- **Note:** No per-address SEAI BER API exists. This is the best available approach.

### 5. EPA GIS WFS
- **URL:** `https://gis.epa.ie/geoserver/EPA/ows`
- **Auth:** None (public WFS)
- **Layer:** `EPA:AIR_MonitoringSites`
- **Use:** Finds nearest air quality monitoring station. 74 active stations across Ireland.
- **Coordinate system:** Irish National Grid (EPSG:29903)

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `MOCK_MODE` | `false` | `true` = use fixture data (no API keys needed) |
| `GOOGLE_APPLICATION_CREDENTIALS` | — | Path to GCP service account JSON key for Vertex AI / Gemini |
| `GEMINI_PROJECT` | `alludiumai-backend` | GCP project with Vertex AI enabled |
| `GEMINI_LOCATION` | `global` | Vertex AI location |
| `PORT` | `3333` | Server port |

---

## Development (Mock Mode)

All real API responses are replicated in `fixtures/` as realistic mock data. MOCK_MODE=true uses these fixtures instead of calling live APIs — no API keys required.

Fixture files:
- `nominatim_blackrock.json`, `nominatim_eircode.json`, `nominatim_invalid.json`, `nominatim_ballinasloe.json`
- `cfram_fluvial_blackrock.json`, `cfram_coastal_blackrock.json` (two separate files for two CFRAM layer queries)
- `cfram_flood_rural_empty.json`, `cfram_coastal_rural_empty.json`
- `gemini_walkability_blackrock.json`, `gemini_walkability_prose.json`
- `gemini_transport_blackrock.json`, `gemini_transport_prose.json`
- `gemini_ber_blackrock.json`, `epa_stations.json`

```bash
MOCK_MODE=true npx tsx src/server.ts
curl "http://localhost:3333/api/score/Blackrock%20Dublin"
# Returns: { total: ~72, grade: "B", mock: true }
# (grade B = 65-79; A requires >= 80)
```

---

## Testing & Validation

```bash
npm test              # Vitest unit + integration tests
npm run typecheck     # TypeScript strict check — zero errors

# Real mode validation (requires GOOGLE_APPLICATION_CREDENTIALS):
curl "http://localhost:3333/api/score/Blackrock%20Dublin"
curl "http://localhost:3333/api/score/Dingle%20Kerry"
curl "http://localhost:3333/api/score/A94%20VP03"            # Eircode
curl "http://localhost:3333/api/score/Enniscorthy%20Wexford" # Rural — flood score 100
```

Live-mode note:
- Grounded Gemini calls can be materially slower than mock mode.
- The server returns a full score even when a live dependency fails, using fixed fallback values.
- In current live validation, `Blackrock Dublin` and `A94 VP03` both returned successful non-mock scores, and a direct real flood lookup for `Enniscorthy Wexford` returned 0 CFRAM features.

---

## Known Data Limitations

- **BER:** No per-address BER API exists in Ireland. SEAI's tool is a web form. Scores reflect area-level averages from SEAI/CSO statistics.
- **CFRAM coverage:** CFRAM only covers designated Flood Risk Areas. Most of rural Ireland has no flood data — this correctly scores as 100 (no flood risk identified), not a data gap.
- **Air quality:** 74 monitoring stations across Ireland. Rural areas >20km from any station score 80 (assumed clean air, no known pollution source).
- **Bus routes:** Gemini Maps reliably identifies DART/Luas/train stations but often can't retrieve specific Dublin Bus route numbers. Bus is scored as binary (present/absent).
- **Walkability scores:** Gemini's built-in walkability score is inconsistent. GreenScore computes its own score from the count of amenity categories returned.
