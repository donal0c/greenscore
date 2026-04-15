# GreenScore v3

Rate any Irish address or Eircode across 6 environmental and liveability factors. Score delivered in under 5 seconds.

## What It Does

Submit any Irish address or Eircode → get a score from 0–100 and a grade (A+ to F), broken down across:

| Factor | Source | Weight |
|--------|--------|--------|
| Walkability | OpenStreetMap (Overpass API) | 20% |
| Public Transport | NTA GTFS static data | 20% |
| Housing Age | CSO SAPS 2022 (Census data) | 20% |
| Flood Risk | OPW CFRAM WFS | 15% |
| Air Quality | EPA monitoring stations | 10% |
| Deprivation | Pobal HP Index 2022 | 15% |

All data sources are free, authoritative, and Irish.

## Example

**Blackrock, Co. Dublin (A94)**

| Factor | Score |
|--------|-------|
| Walkability | 70 |
| Transport | 90 |
| Housing Age | 62 |
| Flood Risk | 40 |
| Air Quality | 75 |
| Deprivation | 78 |
| **Total** | **70 — Grade B** |

```
(70×0.20) + (90×0.20) + (60×0.20) + (40×0.15) + (75×0.10) + (78×0.15)
= 14.0 + 18.0 + 12.4 + 6.0 + 7.5 + 11.7 = 69.6 → 70 (Grade B)
```

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Build data files (run once, ~10 minutes)
```bash
npm run build:all
```

This downloads and parses:
- NTA GTFS_All.zip → ~14,000 transit stops
- CSO SAPS 2022 CSV → 18,919 Small Areas with housing age data
- Pobal HP Deprivation Index 2022 → 3,420 Electoral Divisions
- EPA air quality monitoring stations → 74 stations

Output files saved to `data/`.

### 3. Start the server
```bash
npm run dev
```

Open http://localhost:3000

## API

```
GET /api/score/:address
```

**Example:**
```bash
curl "http://localhost:3000/api/score/A94%20VP03"
curl "http://localhost:3000/api/score/Blackrock%2C%20Dublin"
```

**Response:**
```json
{
  "address": "A94 VP03",
  "coordinates": { "lat": 53.3018, "lng": -6.1788 },
  "routingKey": "A94",
  "total": 69,
  "grade": "B",
  "degraded": false,
  "degradationReasons": [],
  "factors": {
    "walkability": { "score": 70, "fallback": false, "detail": "5/7 amenity categories present within 1km" },
    "transport":   { "score": 90, "fallback": false, "detail": "6 routes + DART within 1km" },
    "housing":     { "score": 62, "fallback": false, "detail": "35% post-2001 homes, 25% pre-1960" },
    "flood":       { "score": 40, "fallback": false, "detail": "75 fluvial flood zone features within 500m" },
    "air":         { "score": 75, "fallback": false, "detail": "Dún Laoghaire station 3.8km (Suburban)" },
    "deprivation": { "score": 78, "fallback": false, "detail": "HP Index: +20.4 (Very Affluent)" }
  },
  "computedAt": "2026-04-15T08:24:00.000Z"
}
```

## Architecture

### Two-Tier Design

**Pre-computed (on startup/weekly):**
- GTFS stop locations + route types
- SAPS housing age per Small Area
- Pobal deprivation per Electoral Division
- EPA station locations

**Real-time (per request, ~3–5s):**
- Geocoding: Nominatim + routing key centroid fallback (100% Eircode coverage)
- Overpass: walkability POI counts with 3-endpoint retry + 7-day cache
- OPW CFRAM: flood zone features (live WFS query)

### Eircode Support

v3 guarantees 100% Eircode coverage via a three-tier geocoding strategy:
1. Nominatim with full Eircode (works for ~12% of Eircodes natively)
2. Nominatim with routing key area name (e.g. A94 → "Blackrock, Dublin, Ireland")
3. Routing key centroid from static TSV (139 entries, guaranteed fallback)

### Degradation

When a data source is unavailable, factor-level fallback values are used. Weights are never renormalised. All six factors are always scored.

## Running Tests

```bash
npm test

# Live smoke test (requires server running):
npx tsx tests/live-smoke.ts
```

## Data Sources

| Source | URL | Refreshed |
|--------|-----|-----------|
| NTA GTFS | https://www.transportforireland.ie/transitData/Data/GTFS_All.zip | Weekly |
| CSO SAPS 2022 | https://www.cso.ie/en/media/csoie/census/census2022/SAPS_2022_Small_Area_UR_171024.csv | Census cycle |
| Pobal 2022 | https://data.gov.ie/dataset/91d486e0-b233-4603-891b-37f10748d0bc/... | Census cycle |
| EPA Stations | airquality.ie feed (fallback from apisidemap.epa.ie) | On demand |
| OPW CFRAM WFS | https://gis.epa.ie/geoserver/EPA/wfs | Live |
| Overpass API | https://overpass.kumi.systems/api/interpreter | 7-day cache |
| Nominatim | https://nominatim.openstreetmap.org/search | Per request |

No API keys required. All sources are free and open.

## Version History

- **v3** (2026-04-15): Complete rewrite. Replaced Gemini grounding with authoritative Irish data sources. Added Deprivation factor. Two-tier pre-computed architecture. <5s response time.
- **v2** (2026-04-14): Gemini-grounded walkability and transport. 35+ second response time. 12.5% Eircode success rate.
- **v1**: Proof of concept.
