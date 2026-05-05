# GreenScore

GreenScore rates an Irish address or Eircode across six environmental and liveability signals, returning a 0-100 score, grade, and factor breakdown.

The app is a lightweight TypeScript/Hono service with a single static HTML/CSS/JavaScript frontend. It uses public Irish/open data sources and does not require API keys.

## Features

- Irish address and Eircode search
- 0-100 GreenScore with A+ to F grading
- Six weighted factors:
  - Walkability from OpenStreetMap/Overpass
  - Public transport from NTA GTFS
  - Housing age from CSO SAPS
  - Flood risk from OPW CFRAM WFS
  - Air quality from EPA monitoring stations
  - Deprivation from Pobal HP Index
- Explicit degraded/fallback status when a live or local data source is unavailable
- Eircode routing-key fallback for coverage when exact public geocoding is unavailable
- Responsive “Irish Environmental Instrument” UI

## How Scoring Works

```text
GreenScore =
  Walkability * 0.20 +
  Transport   * 0.20 +
  Housing     * 0.20 +
  Flood       * 0.15 +
  Air         * 0.10 +
  Deprivation * 0.15
```

Weights are fixed. If a factor cannot be computed, GreenScore uses that factor’s defined fallback value and marks the result as degraded. Weights are never renormalised.

## Eircode Precision

Exact Eircode address-point coordinates are not bundled with this app. When Nominatim resolves an exact Eircode, GreenScore uses that public result. When it does not, GreenScore falls back to the Eircode routing-key centroid and labels that clearly in the API and UI.

For example, `P51 Y070` is scored against the `P51` Mallow routing-key centroid unless an exact public geocoding result is available.

## Requirements

- Node.js 20+
- npm

No API keys are required.

## Setup

Install dependencies:

```bash
npm install
```

Build generated data files:

```bash
npm run build:all
```

This downloads and generates the runtime JSON/GeoJSON files under `data/`. Generated data files are intentionally ignored by Git because they are derived artifacts and some boundary files are large.

Start the app:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

To use another port:

```bash
PORT=4321 npm run dev
```

## API

```http
GET /api/score/:address
```

Example:

```bash
curl "http://localhost:3000/api/score/A94%20VP03"
```

Response shape:

```json
{
  "address": "A94 VP03",
  "resolvedAddress": "Blackrock",
  "geocodingSource": "routing-key-fallback",
  "coordinates": { "lat": 53.3015, "lng": -6.1778 },
  "routingKey": "A94",
  "total": 70,
  "grade": "B",
  "degraded": false,
  "degradationReasons": [],
  "factors": {
    "walkability": { "score": 70, "fallback": false, "detail": "5 of 7 amenity categories found within 1km" },
    "transport": { "score": 90, "fallback": false, "detail": "6 routes within 1km including rail/tram" },
    "housing": { "score": 62, "fallback": false, "detail": "35% built since 2001, 25% built before 1960" },
    "flood": { "score": 40, "fallback": false, "detail": "75 fluvial flood zones within 500m" },
    "air": { "score": 75, "fallback": false, "detail": "Suburban monitoring station 3.8km away" },
    "deprivation": { "score": 78, "fallback": false, "detail": "Very Affluent (20.4)" }
  },
  "computedAt": "2026-05-05T08:24:00.000Z"
}
```

## Scripts

```bash
npm run build:gtfs
npm run build:saps
npm run build:pobal
npm run build:epa
npm run build:all
npm run dev
npm test
```

Live smoke test, with the app already running:

```bash
GREEN_SCORE_BASE_URL=http://localhost:3000 npx tsx tests/live-smoke.ts
```

## Validation

Run the main checks:

```bash
npm test
npx tsc --noEmit
```

Current test coverage includes:

- coordinate conversion
- routing-key loading
- geocoding fallback behaviour
- factor scoring
- weighted score composition
- Overpass cache behaviour

## Data Files

Only `data/eircode-routing-keys.tsv` is committed.

The following files are generated locally by `npm run build:all` and ignored by Git:

- `data/gtfs-stops.json`
- `data/saps-housing.json`
- `data/pobal-deprivation.json`
- `data/epa-stations.json`
- `data/small-areas.geojson`
- `data/electoral-divisions.geojson`

## Licence

MIT
