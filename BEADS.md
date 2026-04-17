# GreenScore v3 — Build Plan (Beads)

*Version: 3.0 | Date: 2026-04-15*

All beads are self-sufficient. Each bead must pass its acceptance criteria before the next bead begins.

**Canonical truth:** All formulas, fallback values, and type definitions are in PLAN.md. Beads reference but do not redefine them.

---

## b1: Foundation

### Objective
Set up TypeScript project with all dependencies, coordinate conversion, type definitions, and the GeoNames routing key loader. No network calls. No scoring.

### Dependencies
None.

### Files to Create
- `package.json`
- `tsconfig.json`
- `src/types.ts`
- `src/coordinates.ts`
- `data/eircode-routing-keys.tsv` (already exists — do NOT overwrite)
- `tests/coordinates.test.ts`

### package.json — Required Dependencies
```json
{
  "name": "greenscore",
  "version": "3.0.0",
  "type": "module",
  "scripts": {
    "build:gtfs": "npx tsx scripts/build-gtfs.ts",
    "build:saps": "npx tsx scripts/build-saps.ts",
    "build:pobal": "npx tsx scripts/build-pobal.ts",
    "build:epa": "npx tsx scripts/build-epa.ts",
    "build:all": "npm run build:gtfs && npm run build:saps && npm run build:pobal && npm run build:epa",
    "dev": "npx tsx watch src/server.ts",
    "start": "node dist/server.js",
    "test": "vitest run"
  },
  "dependencies": {
    "hono": "^4.x",
    "proj4": "^2.x",
    "csv-parse": "^5.x",
    "unzipper": "^0.x",
    "@turf/boolean-point-in-polygon": "^6.x",
    "@turf/helpers": "^6.x"
  },
  "devDependencies": {
    "tsx": "^4.x",
    "typescript": "^5.x",
    "vitest": "^1.x",
    "@types/node": "^20.x",
    "@types/proj4": "^2.x",
    "@types/unzipper": "^0.x"
  }
}
```

### TypeScript Types (src/types.ts)
Define ALL types here. Never duplicate in other files.

```typescript
export interface LatLng {
  lat: number;
  lng: number;
}

export interface IrishGrid {
  easting: number;
  northing: number;
}

export interface RoutingKey {
  key: string;      // e.g. "A94"
  town: string;     // e.g. "Blackrock / Booterstown / Monkstown"
  county: string;   // e.g. "Dublin"
  lat: number;      // centroid latitude
  lng: number;      // centroid longitude
}

export interface EpaStation {
  stationId: string;
  name: string;
  lat: number;
  lng: number;
  stationType: string;   // e.g. "Urban", "Suburban", "Rural"
  distanceKm?: number;   // populated at query time
}

export interface GtfsStop {
  stopId: string;
  stopName: string;
  lat: number;
  lng: number;
  routeIds: string[];      // all route_ids serving this stop
  routeTypes: number[];    // GTFS route_type values (0=tram, 1=metro/DART, 2=rail, 3=bus)
  distanceKm?: number;     // populated at query time
}

export interface SapsHousingData {
  smallAreaId: string;
  pre1919: number;
  y1919to1945: number;
  y1946to1960: number;
  y1961to1970: number;
  y1971to1980: number;
  y1981to1990: number;
  y1991to2000: number;
  y2001to2010: number;
  y2011to2015: number;
  y2016plus: number;
  notStated: number;
  total: number;
}

export interface PobalDeprivationData {
  edId: string;
  edName: string;
  deprivationScore: number;   // Index22_ED_std_rel_wt, range approx -50 to +40
  category: number;           // 1-10
  label: string;              // e.g. "Very Affluent", "Extremely Disadvantaged"
}

export interface FactorResult {
  score: number;        // 0–100
  fallback: boolean;    // true if fallback value was used
  detail: string;       // human-readable explanation
}

export interface GreenScoreResult {
  address: string;
  coordinates: LatLng;
  routingKey: string;
  total: number;        // 0–100, rounded to nearest integer
  grade: string;        // "A+", "A", "B", "C", "D", "F"
  degraded: boolean;    // true if any factor used fallback
  degradationReasons: string[];
  factors: {
    walkability: FactorResult;
    transport: FactorResult;
    housing: FactorResult;
    flood: FactorResult;
    air: FactorResult;
    deprivation: FactorResult;
  };
  computedAt: string;   // ISO 8601 timestamp
}

export interface OverpassPoi {
  id: number;
  lat: number;
  lon: number;
  tags: {
    name?: string;
    amenity?: string;
    shop?: string;
    leisure?: string;
  };
}

export interface GeocodingResult {
  coordinates: LatLng;
  routingKey: string;
  resolvedAddress: string;
  source: 'nominatim' | 'routing-key-fallback';
}

export interface FloodResult {
  fluvialCount: number;
  coastalCount: number;
  inFloodZone: boolean;
}

export interface OverpassResult {
  pois: OverpassPoi[];
  error: string | null;
  fromCache: boolean;
}

export interface CframFeatureCollection {
  type: "FeatureCollection";
  features: Array<{ type: "Feature"; geometry: object; properties: object }>;
}
```

### coordinates.ts

Expose two functions:
- `toIrishGrid(lat: number, lng: number): IrishGrid`
- `haversineKm(a: LatLng, b: LatLng): number`

Irish Grid projection string (copy exactly):
```
+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +ellps=mod_airy +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 +units=m +no_defs
```

### Acceptance Criteria

1. `npm test` passes with zero failures
2. `toIrishGrid(53.3018, -6.1788)` returns easting in range [310000–320000] and northing in range [226000–232000]
3. `toIrishGrid(53.3446, -6.2672)` (Dublin city centre) returns easting in range [315000–318000] and northing in range [231000–236000]
4. `haversineKm({lat: 53.3018, lng: -6.1788}, {lat: 53.3446, lng: -6.2672})` returns value in range [7.0, 8.0] (~7.56km actual haversine)
5. All types in `src/types.ts` compile without errors
6. `data/eircode-routing-keys.tsv` exists and has ≥ 130 rows

### Test Requirements (tests/coordinates.test.ts)

- Test `toIrishGrid` for Blackrock: easting ∈ [310000, 320000], northing ∈ [226000, 232000]
- Test `toIrishGrid` for Dublin city centre: sanity check range
- Test `toIrishGrid` for Galway (53.2744, -9.0491): easting < 200000 (west of origin)
- Test `haversineKm` returns 0.0 for same point
- Test `haversineKm` for known pair (Blackrock to Dublin, ~7.56km): result in range [7.0, 8.0]
- Test that routing key TSV has entry for "A94" → "Blackrock"

### Validation Steps
```bash
npm install
npm test
npx tsx -e "import { toIrishGrid } from './src/coordinates.ts'; console.log(toIrishGrid(53.3018, -6.1788))"
# Expected: { easting: ~315xxx, northing: ~228xxx }
```

---

## b2: Data Pipeline

### Objective
Download and parse all four pre-computed data sources (GTFS, SAPS, Pobal, EPA). Save to `data/` as JSON files. These scripts run once before first server start (and weekly for freshness).

### Dependencies
b1 complete (types available, dependencies installed).

### Files to Create
- `scripts/build-gtfs.ts`
- `scripts/build-saps.ts`
- `scripts/build-pobal.ts`
- `scripts/build-epa.ts`

### Output Files (in data/)
- `data/gtfs-stops.json`
- `data/saps-housing.json`
- `data/pobal-deprivation.json`
- `data/epa-stations.json`

---

### Script 1: build-gtfs.ts

**Purpose:** Download GTFS_All.zip, parse stops.txt + routes.txt + trips.txt + stop_times.txt, build a lookup of stops with their associated route IDs and route types.

**Source URL:** `https://www.transportforireland.ie/transitData/Data/GTFS_All.zip`
**Download to:** `data/tmp/GTFS_All.zip` (tmp directory, delete after parsing)

**GTFS files needed:**
- `stops.txt` — stop_id, stop_name, stop_lat, stop_lon
- `routes.txt` — route_id, route_short_name, route_type
- `trips.txt` — route_id, trip_id
- `stop_times.txt` — trip_id, stop_id

**Parse logic:**
1. `routes.txt` → Map<route_id, {routeShortName, routeType}>
2. `trips.txt` → Map<trip_id, route_id>
3. `stop_times.txt` → Map<stop_id, Set<trip_id>>
4. For each stop_id in stops.txt:
   - Find all trip_ids serving it
   - Find all route_ids for those trips
   - Deduplicate route_ids and their route_types
5. Output: array of GtfsStop objects

**Output shape (data/gtfs-stops.json):**
```json
[
  {
    "stopId": "8220DB000001",
    "stopName": "Blackrock DART",
    "lat": 53.3018,
    "lng": -6.1788,
    "routeIds": ["DART", "7", "7A", "46A"],
    "routeTypes": [1, 3, 3, 3]
  }
]
```

**Expected output:** ~50,000 stops (all Irish public transport)
**Expected file size:** ~15–25MB

### Script 2: build-saps.ts

**Purpose:** Download CSO SAPS 2022 CSV and OSi Small Area boundary GeoJSON. Parse housing age columns. Save indexed data for runtime lookups.

**Source URLs:**
- CSV: `https://www.cso.ie/en/media/csoie/census/census2022/SAPS_2022_Small_Area_UR_171024.csv`
- Boundaries: downloaded automatically via curl (see below — do NOT require manual download)

**Automated boundary download (build-saps.ts must run this):**
```bash
curl -L "https://data-osi.opendata.arcgis.com/api/download/v1/items/4db428497b7d44d8b2e83b01fba0752c/geojson?layers=0" \
  -o data/small-areas.geojson
# If curl exits non-zero, log error and exit 1
```

**SAPS columns to extract:**
- `GUID` (Small Area identifier — join key to boundaries)
- `T6_2_PRE19H`, `T6_2_19_45H`, `T6_2_46_60H`
- `T6_2_61_70H`, `T6_2_71_80H`, `T6_2_81_90H`, `T6_2_91_00H`
- `T6_2_01_10H`, `T6_2_11_15H`, `T6_2_16LH`
- `T6_2_NSH` (not stated)
- `T6_2_TH` (total)

**Output shape (data/saps-housing.json):**
```json
[
  {
    "smallAreaId": "267099001",
    "pre1919": 12,
    "y1919to1945": 8,
    "y1946to1960": 15,
    "y1961to1970": 22,
    "y1971to1980": 31,
    "y1981to1990": 28,
    "y1991to2000": 19,
    "y2001to2010": 35,
    "y2011to2015": 11,
    "y2016plus": 7,
    "notStated": 4,
    "total": 192
  }
]
```

**Note:** The boundary GeoJSON is separate from this file and used at runtime by `sapsIndex.ts` for point-in-polygon lookups. Boundaries file: `data/small-areas.geojson`.

### Script 3: build-pobal.ts

**Purpose:** Download Pobal HP Deprivation Index 2022 CSV and CSO Electoral Division boundaries. Parse deprivation scores.

**Source URLs:**
- CSV: `https://data.gov.ie/dataset/91d486e0-b233-4603-891b-37f10748d0bc/resource/0806f07b-b514-4769-bd3d-649da87ad205/download/hp-deprivation-index-scores-2022.csv`
- ED Boundaries: downloaded automatically via curl (see below — do NOT require manual download)

**Automated boundary download (build-pobal.ts must run this):**
```bash
curl -L "https://opendata.arcgis.com/api/v3/datasets/44e55f0a394045f5b8be1d0e944be4ef_0/downloads/data?format=geojson&spatialRefId=4326" \
  -o data/electoral-divisions.geojson
# If curl exits non-zero, log error and exit 1
```

**Pobal columns to extract:**
- `ED_ID_STR` (join key)
- `ED_ENGLISH` (name)
- `Index22_ED_std_rel_wt` (deprivation score — the primary metric)
- `Index22_ED_rel_wt_cat` (category 1–10)
- `Index22_ED_rel_wt_lab` (label)

**Output shape (data/pobal-deprivation.json):**
```json
[
  {
    "edId": "267099",
    "edName": "Blackrock",
    "deprivationScore": 20.4,
    "category": 9,
    "label": "Very Affluent"
  }
]
```

**Boundaries file:** `data/electoral-divisions.geojson`

### Script 4: build-epa.ts

**Purpose:** Fetch all 74 EPA air quality monitoring stations and save to JSON.

**Source URL:**
```
https://apisidemap.epa.ie/arcgis/rest/services/monitoring/Monitoring_sites/FeatureServer/0/query?where=MonitoringType='AirQuality'&outFields=*&f=json
```

**IMPORTANT:** The `where=` clause already filters to `MonitoringType='AirQuality'`. Do NOT add a separate `SiteType` filter — that field does not exist on this endpoint and will return empty results.

**Fields to extract from response:**
- `attributes.StationID` → stationId
- `attributes.StationName` → name
- `attributes.SiteType` → stationType (Urban/Suburban/Rural)
- `geometry.x` → longitude (WGS84)
- `geometry.y` → latitude (WGS84)

**Output shape (data/epa-stations.json):**
```json
[
  {
    "stationId": "EPA-0001",
    "name": "Dún Laoghaire",
    "lat": 53.2948,
    "lng": -6.1346,
    "stationType": "Suburban"
  }
]
```

**Expected output:** ~74 stations
**Validate:** File must have ≥ 50 entries (at least 50 stations expected)

---

### Acceptance Criteria

1. `npm run build:all` completes without error
2. `data/gtfs-stops.json` exists with ≥ 40,000 entries
3. `data/saps-housing.json` exists with ≥ 18,000 entries (one per small area)
4. `data/pobal-deprivation.json` exists with ≥ 3,000 entries (one per ED)
5. `data/epa-stations.json` exists with ≥ 50 entries
6. EPA file includes at least one station with `stationType: "Urban"` and one with `stationType: "Suburban"`
7. GTFS file includes at least one stop with a route_type of 1 (DART/metro)
8. SAPS entry for any Dublin small area has `total > 0`

### Test Requirements
No unit tests required for scripts (they are data pipeline utilities). However each script must:
- Print progress to stdout (`Parsed N records...`)
- Print final count on success
- Exit with code 1 and helpful message on download failure

### Validation Steps
```bash
npm run build:all
# Should complete in < 10 minutes

# Spot checks:
node -e "const d = JSON.parse(require('fs').readFileSync('data/gtfs-stops.json')); console.log('GTFS stops:', d.length)"
node -e "const d = JSON.parse(require('fs').readFileSync('data/saps-housing.json')); console.log('SAPS areas:', d.length)"
node -e "const d = JSON.parse(require('fs').readFileSync('data/pobal-deprivation.json')); console.log('Pobal EDs:', d.length)"
node -e "const d = JSON.parse(require('fs').readFileSync('data/epa-stations.json')); console.log('EPA stations:', d.length)"
```

### Implementation Notes

**GTFS file sizes:** `stop_times.txt` may be 500MB+. Do NOT load entire file into memory. Use streaming CSV parser (`csv-parse` with `createReadStream`). Build the trip→stop mapping in a streaming pass.

**GTFS parsing order matters:**
1. Parse routes.txt first (small)
2. Parse trips.txt second (medium)
3. Parse stop_times.txt last (large, streaming)
4. Then parse stops.txt to build final output

**CSO SAPS file:** ~18,000 rows, ~200 columns. Use csv-parse with `columns: true`. Only select the columns listed above — ignore others.

**Pobal CSV encoding:** May have BOM or Windows line endings. Use `csv-parse` with `bom: true` option.

---

## b3: Geocoding + Real-Time Fetchers

### Objective
Implement: (1) geocoding with Nominatim + routing key centroid fallback, (2) Overpass walkability fetcher with multi-endpoint retry and caching, (3) OPW CFRAM flood zone fetcher. Also implement the in-memory index loaders for pre-computed data.

### Dependencies
b1 and b2 complete (types defined, data files exist).

### Files to Create
- `src/geocoding.ts`
- `src/fetchers/overpass.ts`
- `src/fetchers/cfram.ts`
- `src/fetchers/epa.ts`
- `src/data/gtfsIndex.ts`
- `src/data/sapsIndex.ts`
- `src/data/pobalIndex.ts`
- `tests/geocoding.test.ts`
- `fixtures/blackrock.json`
- `fixtures/rural-westport.json`
- `fixtures/limerick-disadvantaged.json`
- `fixtures/cfram-coastal.json`

---

### geocoding.ts

Implement `geocodeAddress(input: string): Promise<{ coordinates: LatLng; routingKey: string; resolvedAddress: string }>`

**Logic (see PLAN.md Geocoding Strategy section for full spec):**
1. Normalize input: uppercase, strip spaces, detect if Eircode pattern (e.g. /^[A-Z0-9]{3}\s?[A-Z0-9]{4}$/)
2. Try Nominatim with input as-is (countrycodes=ie)
3. If Eircode and no result: extract routing key (chars 0–2), look up town from TSV, try Nominatim with "TOWN, COUNTY, Ireland"
4. If still no result: use routing key centroid from TSV
5. If no routing key found: throw GeocodingError

**Nominatim request:**
```
GET https://nominatim.openstreetmap.org/search
  ?q={encoded_query}
  &countrycodes=ie
  &format=json
  &limit=1
  &addressdetails=0
User-Agent: GreenScore/3.0 (greenscore.ie)
```

**Note:** Nominatim requires a `User-Agent` header. Requests without it may be rate-limited or blocked.

**Routing key TSV format:**
```
key\ttown\tcounty\tlat\tlng
A94\tBlackrock / Booterstown / Monkstown\tDublin\t53.3018\t-6.1788
```

If the TSV does not already include lat/lng columns, the geocoding script must geocode each routing key town via Nominatim once and update the TSV. Add this as a one-time `scripts/seed-routing-key-centroids.ts` script.

---

### fetchers/overpass.ts

Implement `fetchWalkability(lat: number, lng: number, routingKey: string): Promise<OverpassResult>`

**Endpoints (try in order, stop on first success):**
1. `https://overpass.kumi.systems/api/interpreter`
2. `https://overpass-api.de/api/interpreter`
3. `https://overpass.private.coffee/api/interpreter`

**Query (POST body, application/x-www-form-urlencoded, key=`data`):**
```
[out:json][timeout:25];
(
  node["shop"="supermarket"](around:1000,{LAT},{LNG});
  way["shop"="supermarket"](around:1000,{LAT},{LNG});
  node["amenity"="pharmacy"](around:1000,{LAT},{LNG});
  node["amenity"="doctors"](around:1000,{LAT},{LNG});
  node["amenity"="school"](around:1000,{LAT},{LNG});
  node["leisure"="park"](around:1000,{LAT},{LNG});
  way["leisure"="park"](around:1000,{LAT},{LNG});
  relation["leisure"="park"](around:1000,{LAT},{LNG});
  node["amenity"="cafe"](around:1000,{LAT},{LNG});
  node["amenity"="restaurant"](around:1000,{LAT},{LNG});
);
out center;
```

**Per-endpoint timeout:** 10 seconds (move to next endpoint if timeout or empty response)

**Caching:** Cache results in memory keyed by routing key (3-char prefix of nearest Eircode area). TTL: 7 days. Cache is populated when a result is successfully returned. On next request for same routing key within TTL, return cached result.

**Response shape (Overpass JSON):**
```json
{
  "elements": [
    {
      "type": "node",
      "id": 123456789,
      "lat": 53.3021,
      "lon": -6.1801,
      "tags": {
        "amenity": "cafe",
        "name": "Hatch Coffee"
      }
    }
  ]
}
```

**Returns:** `Promise<OverpassResult>` (type from types.ts)

**Note on `out center;`:** Using `out center;` instead of `out body;` adds `center.lat`/`center.lon` to way and relation elements (e.g. parks). Mapper code should use `element.lat ?? element.center?.lat` when extracting coordinates. `OverpassPoi` lat/lon fields are populated from `lat`/`lon` for nodes and from `center.lat`/`center.lon` for ways/relations — no type change needed.

**Contract:**
- All 3 endpoints fail → `{ pois: [], error: "all overpass endpoints failed", fromCache: false }`
- Success but no POIs found → `{ pois: [], error: null, fromCache: false }`
- Success with POIs → `{ pois: [...], error: null, fromCache: false }` (or `fromCache: true` if cache hit)

**Scorer behaviour (scoreWalkability):**
- `error !== null` → use walkability fallback (50), `fallback: true`
- `error === null && pois.length === 0` → genuine empty area, score = 0 (or per category table with 0 categories), `fallback: false`

---

### fetchers/cfram.ts

Implement `fetchFloodZones(easting: number, northing: number): Promise<{ fluvialCount: number; coastalCount: number }>`

**Endpoint:** `https://gis.epa.ie/geoserver/EPA/wfs`

**Two queries (one per layer):**

Layer 1 (fluvial):
```
SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature
&TYPENAMES=EPA:CFRAM_FluvialFloodZone_A
&BBOX={easting-500},{northing-500},{easting+500},{northing+500},urn:ogc:def:crs:EPSG::29902
&OUTPUTFORMAT=application/json
```

Layer 2 (coastal):
```
SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature
&TYPENAMES=EPA:CFRAM_CoastalFloodZone_A
&BBOX={easting-500},{northing-500},{easting+500},{northing+500},urn:ogc:def:crs:EPSG::29902
&OUTPUTFORMAT=application/json
```

**Returns:** `{ fluvialCount: number, coastalCount: number }`

- `fluvialCount` = number of features in fluvial response
- `coastalCount` = number of features in coastal response

**On error/timeout:** Return `{ fluvialCount: -1, coastalCount: -1 }` (signals fallback to scorer)

**Timeout per request:** 5 seconds

---

### fetchers/epa.ts

Implement `loadEpaStations(): EpaStation[]` — loads from `data/epa-stations.json` at startup.

Implement `findNearestStation(lat: number, lng: number, stations: EpaStation[]): EpaStation & { distanceKm: number }` — returns nearest station with distance attached.

---

### Data Index Loaders

**src/data/gtfsIndex.ts**

Does NOT auto-load at module initialization. Exports an explicit async `load()` function.

```typescript
export async function load(): Promise<void>  // called at server startup
export function findStopsNearby(lat: number, lng: number, radiusKm: number): GtfsStop[]
```
- `findStopsNearby` throws if called before `load()` completes
- Use `haversineKm` from coordinates.ts
- Return all stops within radiusKm (1.0 for transport scoring)
- Each returned stop has `distanceKm` populated

**src/data/sapsIndex.ts**

Does NOT auto-load at module initialization. Exports an explicit async `load()` function.

```typescript
export async function load(): Promise<void>  // called at server startup
export function findSapsForPoint(lat: number, lng: number): SapsHousingData | null
```
- Loads `data/saps-housing.json` and `data/small-areas.geojson` when `load()` is called
- Use `@turf/boolean-point-in-polygon` to find which Small Area the point falls in
- Return the matching `SapsHousingData`, or `null` if no match

**src/data/pobalIndex.ts**

Does NOT auto-load at module initialization. Exports an explicit async `load()` function.

```typescript
export async function load(): Promise<void>  // called at server startup
export function findPobalForPoint(lat: number, lng: number): PobalDeprivationData | null
```
- Loads `data/pobal-deprivation.json` and `data/electoral-divisions.geojson` when `load()` is called
- Use `@turf/boolean-point-in-polygon` to find which ED the point falls in
- Return the matching `PobalDeprivationData`, or `null` if no match

---

### Fixture Files

Each fixture file represents a pre-computed expected response for a known location. Used by scoring and e2e tests.

**fixtures/blackrock.json**
```json
{
  "label": "Blackrock, Co. Dublin",
  "coordinates": { "lat": 53.3018, "lng": -6.1788 },
  "routingKey": "A94",
  "overpassPois": {
    "supermarket": 2, "pharmacy": 4, "doctors": 4,
    "school": 0, "park": 0, "cafe": 18, "restaurant": 13
  },
  "categoriesPresent": 5,
  "gtfsRouteCount": 6,
  "gtfsHasRail": true,
  "saps": {
    "post2001Pct": 0.35,
    "pre1960Pct": 0.25
  },
  "cfram": { "fluvialCount": 75, "coastalCount": 0 },
  "epaDistanceKm": 3.8,
  "epaStationType": "Suburban",
  "pobalScore": 20.4,
  "expectedScores": {
    "walkability": 70,
    "transport": 90,
    "housing": 62,
    "flood": 40,
    "air": 75,
    "deprivation": 78
  },
  "expectedTotal": 70,
  "expectedGrade": "B"
}
```

Note: The walkability score in this fixture (70) is derived from `categoriesPresent: 5` → score 70 per the scoring table. Total: (70×0.20)+(90×0.20)+(62×0.20)+(40×0.15)+(75×0.10)+(78×0.15) = 14+18+12.4+6+7.5+11.7 = 69.6 → **70, Grade B**.

**fixtures/rural-westport.json**
```json
{
  "label": "Westport, Co. Mayo",
  "coordinates": { "lat": 53.8008, "lng": -9.5224 },
  "routingKey": "F28",
  "overpassPois": {
    "supermarket": 1, "pharmacy": 1, "doctors": 1,
    "school": 1, "park": 0, "cafe": 3, "restaurant": 2
  },
  "categoriesPresent": 6,
  "gtfsRouteCount": 1,
  "gtfsHasRail": false,
  "saps": {
    "post2001Pct": 0.28,
    "pre1960Pct": 0.30
  },
  "cfram": { "fluvialCount": 0, "coastalCount": 0 },
  "epaDistanceKm": 18.5,
  "epaStationType": "Rural",
  "pobalScore": -5.0,
  "expectedScores": {
    "walkability": 85,
    "transport": 20,
    "housing": 40,
    "flood": 100,
    "air": 90,
    "deprivation": 50
  },
  "expectedTotal": 61,
  "expectedGrade": "C"
}
```

Verification: (85×0.20) + (20×0.20) + (40×0.20) + (100×0.15) + (90×0.10) + (50×0.15) = 17 + 4 + 8 + 15 + 9 + 7.5 = 60.5 → **61** (Grade C)

**fixtures/limerick-disadvantaged.json**
```json
{
  "label": "John's A, Limerick City",
  "coordinates": { "lat": 52.6580, "lng": -8.6270 },
  "routingKey": "V94",
  "overpassPois": {
    "supermarket": 1, "pharmacy": 2, "doctors": 1,
    "school": 2, "park": 1, "cafe": 4, "restaurant": 3
  },
  "categoriesPresent": 7,
  "gtfsRouteCount": 8,
  "gtfsHasRail": false,
  "saps": {
    "post2001Pct": 0.25,
    "pre1960Pct": 0.40
  },
  "cfram": { "fluvialCount": 12, "coastalCount": 0 },
  "epaDistanceKm": 1.2,
  "epaStationType": "Urban",
  "pobalScore": -44.92,
  "expectedScores": {
    "walkability": 100,
    "transport": 70,
    "housing": 24,
    "flood": 40,
    "air": 55,
    "deprivation": 6
  },
  "expectedTotal": 51,
  "expectedGrade": "D"
}
```

Housing score: pctPost2001=0.25, pctPre1960=0.40 → 0.25×240=60; 0.40×90=36; score = 60−36 = 24 ✓

Deprivation: ((−44.92+50)/90)×100 = (5.08/90)×100 = 5.64 → **6** ✓

Verification: (100×0.20) + (70×0.20) + (24×0.20) + (40×0.15) + (55×0.10) + (6×0.15) = 20 + 14 + 4.8 + 6 + 5.5 + 0.9 = 51.2 → **51** (Grade D)

**fixtures/cfram-coastal.json**
```json
{
  "label": "Clontarf / North Dublin coast (coastal flood test)",
  "coordinates": { "lat": 53.3620, "lng": -6.2190 },
  "routingKey": "D03",
  "cfram": { "fluvialCount": 0, "coastalCount": 8 },
  "expectedScores": {
    "flood": 60
  }
}
```

---

### Acceptance Criteria

1. `geocodeAddress("A94 VP03")` returns coordinates within 1km of (53.3018, -6.1788)
2. `geocodeAddress("H91 E1XY")` returns coordinates within 15km of Galway city centre (53.2744, -9.0491) — routing key fallback must fire
3. `geocodeAddress("P51 Y070")` returns coordinates within 20km of Cork city centre (51.8985, -8.4756)
4. `geocodeAddress("Blackrock, Dublin")` returns coordinates within 3km of (53.3018, -6.1788)
5. `geocodeAddress("ZZZZZZ")` throws a GeocodingError
6. `fetchWalkability(53.3018, -6.1788, "A94")` returns `OverpassResult` (may have empty pois if Overpass is down — error field set)
7. `fetchFloodZones(315000, 228000)` returns `{ fluvialCount: number, coastalCount: number }`
8. `loadEpaStations()` returns ≥ 50 stations
9. `findStopsNearby(53.3018, -6.1788, 1.0)` returns ≥ 1 stop (DART at Blackrock)
10. All fixture files are valid JSON and can be parsed without error

### Test Requirements (tests/geocoding.test.ts)

- Test routing key extraction from Eircode "A94VP03" → "A94"
- Test routing key extraction from "D6W 1234" → "D6W" (3-char key with letter)
- Test Nominatim fallback fires when Eircode not found (mock Nominatim returning empty)
- Test centroid fallback fires when area name also fails (mock both returning empty)
- Test plain text address geocoding ("Grafton Street, Dublin")
- Test GeocodingError thrown for invalid input "ZZZZZZ"

### Validation Steps
```bash
npm test

# Live smoke test (requires network):
npx tsx -e "
import { geocodeAddress } from './src/geocoding.ts';
const r = await geocodeAddress('A94 VP03');
console.log('A94 VP03:', r);
const r2 = await geocodeAddress('H91 E1XY');
console.log('H91 E1XY (should fallback):', r2);
"
```

---

## b4: Scoring Engine

### Objective
Implement all six factor scorers and the GreenScore composer. Uses pre-computed index lookups (from b3) and applies the exact formulas from PLAN.md. Produces a complete GreenScoreResult.

### Dependencies
b1, b2, b3 complete.

### Files to Create
- `src/scoring/walkability.ts`
- `src/scoring/transport.ts`
- `src/scoring/housing.ts`
- `src/scoring/flood.ts`
- `src/scoring/air.ts`
- `src/scoring/deprivation.ts`
- `src/scoring/index.ts`
- `tests/scoring.test.ts`

---

### Scoring Module Interface

Each scorer takes pre-fetched data and returns `FactorResult`:

```typescript
// walkability.ts
export function scoreWalkability(pois: OverpassPoi[]): FactorResult

// transport.ts
export function scoreTransport(stops: GtfsStop[]): FactorResult

// housing.ts
export function scoreHousing(saps: SapsHousingData | null): FactorResult

// flood.ts
export function scoreFlood(counts: { fluvialCount: number; coastalCount: number }): FactorResult

// air.ts
export function scoreAir(station: (EpaStation & { distanceKm: number }) | null): FactorResult

// deprivation.ts
export function scoreDeprivation(pobal: PobalDeprivationData | null): FactorResult
```

---

### Exact Scoring Formulas (implement exactly as specified)

**scoreWalkability(pois: OverpassPoi[])**

Categories and their detection tags:
```
supermarket:  tags.shop === "supermarket"
pharmacy:     tags.amenity === "pharmacy"
doctors:      tags.amenity === "doctors"
school:       tags.amenity === "school"
park:         tags.leisure === "park"
cafe:         tags.amenity === "cafe"
restaurant:   tags.amenity === "restaurant"
```

Count categories with ≥ 1 POI present (0–7).

| Categories | Score |
|-----------|-------|
| 7 | 100 |
| 6 | 85 |
| 5 | 70 |
| 4 | 55 |
| 3 | 40 |
| 2 | 25 |
| 1 | 10 |
| 0 | 0 |

If pois is empty array AND Overpass returned empty (not an error): score = 0, fallback = false, detail = "No amenities found within 1km"
If pois call threw an error: score = 50, fallback = true

**scoreTransport(stops: GtfsStop[])**

```
uniqueRouteIds = new Set of all routeIds across all stops
routeCount = uniqueRouteIds.size
hasRail = any stop has routeTypes containing 0, 1, or 2

if routeCount >= 10: baseScore = 100
else if routeCount >= 5: baseScore = 70
else if routeCount >= 2: baseScore = 40
else if routeCount === 1: baseScore = 20
else: baseScore = 0

railBonus = hasRail ? 20 : 0
score = Math.min(100, baseScore + railBonus)
fallback = false
```

If stops is empty array: score = 0, fallback = false
If data unavailable (index failed to load): score = 30, fallback = true

**scoreHousing(saps: SapsHousingData | null)**

```
if saps is null: return { score: 50, fallback: true, detail: "Housing data unavailable" }

if saps.total === 0: return { score: 50, fallback: true, detail: "Total dwellings is zero" }

post2001 = saps.y2001to2010 + saps.y2011to2015 + saps.y2016plus
pre1960  = saps.pre1919 + saps.y1919to1945 + saps.y1946to1960
total    = saps.total

pctPost2001 = post2001 / total
pctPre1960  = pre1960  / total

baseScore = pctPost2001 * 240   // can exceed 100 before cap
penalty   = pctPre1960  * 90
raw       = baseScore - penalty
score     = Math.round(Math.max(0, Math.min(100, raw)))
fallback  = false
```

**scoreFlood(counts)**

```
if counts.fluvialCount === -1 || counts.coastalCount === -1:
  return { score: 70, fallback: true, detail: "Flood data unavailable" }

hasFluvial = counts.fluvialCount > 0
hasCoastal = counts.coastalCount > 0

if !hasFluvial && !hasCoastal: score = 100, detail = "Not in a CFRAM-modelled flood zone"
else if hasFluvial && hasCoastal: score = 20, detail = "{fluvialCount} fluvial + {coastalCount} coastal flood zones within 500m"
else if hasFluvial: score = 40, detail = "{fluvialCount} fluvial flood zones within 500m"
else: score = 60, detail = "{coastalCount} coastal flood zones within 500m"
```

**scoreAir(station)**

```
if station is null:
  return { score: 75, fallback: true, detail: "Air quality data unavailable" }

d = station.distanceKm
t = station.stationType  // "Urban" | "Suburban" | "Rural" | other

if d < 5:
  if t === "Urban":    score = 55
  elif t === "Suburban": score = 75
  else:               score = 90
elif d < 15:
  score = 80
else:
  score = 90

fallback = false
```

**scoreDeprivation(pobal)**

```
if pobal is null:
  return { score: 50, fallback: true, detail: "Deprivation data unavailable" }

// Range: -50 to +40, span = 90
raw = pobal.deprivationScore
score = Math.round(Math.max(0, Math.min(100, ((raw + 50) / 90) * 100)))
fallback = false
```

---

### Composer (src/scoring/index.ts)

```typescript
export async function computeGreenScore(address: string): Promise<GreenScoreResult>
```

**Weights (defined as constants — do not recompute):**
```typescript
const WEIGHTS = {
  walkability:  0.20,
  transport:    0.20,
  housing:      0.20,
  flood:        0.15,
  air:          0.10,
  deprivation:  0.15,
};
// Sum = 1.00
```

**Grade assignment:**
```
score >= 90 → "A+"
score >= 80 → "A"
score >= 70 → "B"
score >= 60 → "C"
score >= 50 → "D"
else        → "F"
```

**Total calculation:**
```
total = (walkability.score × 0.20) + (transport.score × 0.20) + (housing.score × 0.20)
      + (flood.score × 0.15) + (air.score × 0.10) + (deprivation.score × 0.15)
total = Math.round(total)
```

**Degradation:**
```
degraded = any factor has fallback === true
degradationReasons = factors where fallback === true, mapped to human strings
```

---

### Acceptance Criteria

1. `scoreWalkability` with Blackrock POIs (categories: supermarket✓ pharmacy✓ doctors✓ park✗ cafe✓ restaurant✓ school✗) = 5 categories → **70**
2. `scoreTransport` with 6 routes including DART (route_type=1) → base 70 + 20 rail = **90**
3. `scoreHousing` with `{ pre1919:12, y1919to1945:8, y1946to1960:15, ..., y2001to2010:35, y2011to2015:11, y2016plus:7, total:192 }`:
   - post2001 = 53, pctPost2001 = 0.276, baseScore = 33.1
   - pre1960 = 35, pctPre1960 = 0.182, penalty = 5.5
   - raw = 0.35×240 − 0.25×90 = 84−22.5 = 61.5, score = **62**
4. `scoreFlood({ fluvialCount: 75, coastalCount: 0 })` → **40**
5. `scoreFlood({ fluvialCount: 0, coastalCount: 8 })` → **60**
6. `scoreFlood({ fluvialCount: 0, coastalCount: 0 })` → **100**
7. `scoreAir({ distanceKm: 3.8, stationType: "Suburban" })` → **75**
8. `scoreDeprivation({ deprivationScore: -44.92 })` → **6** (verify: ((−44.92+50)/90)×100 = 5.64 → 6)
9. `scoreDeprivation({ deprivationScore: 20.4 })` → **78** (verify: ((20.4+50)/90)×100 = 78.2 → 78)
10. Full Blackrock fixture: total = **70**, grade = **"B"**
    - walkability: 5 categories → 70
    - transport: 6 routes + rail → 90
    - housing: fixture uses 62 (post=0.35×240=84, pre=0.25×90=22.5, raw=61.5→62)
    - flood: 75 fluvial → 40
    - air: 3.8km Suburban → 75
    - deprivation: 20.4 → 78
    - Verify: (70×0.20)+(90×0.20)+(62×0.20)+(40×0.15)+(75×0.10)+(78×0.15) = 14+18+12.4+6+7.5+11.7 = 69.6 → **70** (Grade B) ✓

### Test Requirements (tests/scoring.test.ts)

- Test each scorer independently with known inputs (8 tests minimum per scorer)
- Test fallback values for each scorer when input is null/error
- Test that WEIGHTS sum to exactly 1.00
- Test grade boundaries: score 89 → "A", score 90 → "A+", score 69 → "C", score 70 → "B"
- Test Blackrock fixture end-to-end (mock all fetchers with fixture values)
- Test Westport fixture end-to-end
- Test degraded response when one factor returns fallback
- Test that `degradationReasons` is empty array when no fallbacks used

### Validation Steps
```bash
npm test -- tests/scoring.test.ts

# Spot check formulas:
npx tsx -e "
import { scoreDeprivation } from './src/scoring/deprivation.ts';
console.log(scoreDeprivation({ edId:'x', edName:'Johns A', deprivationScore: -44.92, category:1, label:'Extremely Disadvantaged' }));
// Expected: { score: 6, fallback: false, ... }
"
```

---

## b5: Server + UI

### Objective
Hono HTTP server exposing `GET /api/score/:address` and a dark-theme single-page UI at `/`. Server loads all pre-computed data at startup. Handles errors and degraded responses cleanly.

### Dependencies
b1–b4 complete.

### Files to Create
- `src/server.ts`
- `public/index.html`

---

### Server (src/server.ts)

**Startup sequence:**
1. Load EPA stations (`loadEpaStations()`)
2. Load GTFS index (`gtfsIndex.load()`)
3. Load SAPS index (`sapsIndex.load()`)
4. Load Pobal index (`pobalIndex.load()`)
5. Log startup time and record counts
6. Start Hono on port 3000 (or `process.env.PORT`)

**Routes:**

```
GET /api/score/:address
  → URL-decode :address
  → Call computeGreenScore(address)
  → Return GreenScoreResult as JSON
  → On GeocodingError: 400 { error: "Address could not be geocoded", address }
  → On other error: 500 { error: "Internal error" }

GET /health
  → { status: "ok", uptime: <seconds> }

GET /
  → Serve public/index.html
```

**Response headers:**
- `Content-Type: application/json`
- `Access-Control-Allow-Origin: *`
- `Cache-Control: no-cache` (scores are real-time)

---

### UI (public/index.html)

Single HTML file. No build step. Dark theme.

**Required elements:**
- Title: "GreenScore" with subtitle "Rate any Irish address or Eircode"
- Input field: placeholder "Enter address or Eircode, e.g. A94 VP03"
- Submit button: "Score This Address"
- Loading state: spinner with text "Fetching data..."
- Result display:
  - Large score number (0–100) with grade letter (A+/A/B/C/D/F)
  - Six factor bars showing individual scores (0–100 scale)
  - Factor labels: Walkability, Transport, Housing, Flood Risk, Air Quality, Deprivation
  - Degradation notice: amber warning if `degraded: true` listing reasons
  - "Not in a CFRAM-modelled flood zone" note when fluvial=0 AND coastal=0

**Colour scheme:**
- Background: #1a1a2e
- Cards: #16213e
- Primary text: #e0e0e0
- Accent: #00b4d8
- Good (≥70): #4caf50
- Average (50–69): #ff9800
- Poor (<50): #f44336

**Score colours:** Apply to the large score number based on grade:
- A+, A: #4caf50
- B: #8bc34a
- C: #ff9800
- D: #ff5722
- F: #f44336

---

### Acceptance Criteria

1. `npm run dev` starts server without error
2. `curl "http://localhost:3000/api/score/A94%20VP03"` returns JSON with `total`, `grade`, `factors`
3. `curl "http://localhost:3000/api/score/ZZZZZZ"` returns HTTP 400
4. `curl "http://localhost:3000/health"` returns `{ "status": "ok" }`
5. `http://localhost:3000` loads the UI in a browser
6. Submitting "Blackrock, Dublin" in UI shows a score and six factor bars
7. `total` is always an integer (Math.round applied)
8. `grade` is always one of: "A+", "A", "B", "C", "D", "F"
9. Response includes `computedAt` ISO timestamp

### Validation Steps
```bash
npm run dev &
sleep 5

# Health check
curl -s http://localhost:3000/health | node -e "const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); console.assert(d.status==='ok')"

# Score check (Eircode)
curl -s "http://localhost:3000/api/score/A94%20VP03" | node -e "
const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8'));
console.log('Total:', d.total, 'Grade:', d.grade);
console.assert(d.total >= 0 && d.total <= 100);
console.assert(['A+','A','B','C','D','F'].includes(d.grade));
"

# Error handling
curl -s -o /dev/null -w "%{http_code}" "http://localhost:3000/api/score/ZZZZZZ"
# Expected: 400
```

---

## b6: End-to-End Validation

### Objective
Validate the full system with real Irish inputs across urban, suburban, rural, coastal, and disadvantaged areas. Confirm scoring accuracy, degradation handling, and edge cases. Identify any gaps before shipping.

### Dependencies
b1–b5 complete and server running.

### Files to Create
- `tests/e2e.test.ts`
- `tests/live-smoke.ts` (manual run, hits real APIs)

---

### Test Matrix (live-smoke.ts)

Run all inputs and log results. Do not assert exact scores — assert ranges and that response is valid.

| Input | Type | Expected grade range | Key checks |
|-------|------|---------------------|------------|
| `A94 VP03` | Eircode (Blackrock) | B | walkability > 60, transport > 80 |
| `H91 E1XY` | Eircode (Galway, likely fallback) | B–C | geocoding fallback fires, still returns score |
| `P51 Y070` | Eircode (Cork, likely fallback) | B–C | geocoding fallback fires |
| `Grafton Street, Dublin 2` | Plain text | A–B | high walkability, high transport |
| `Achill Island, Co. Mayo` | Rural | D–F | low transport, low walkability |
| `Clontarf, Dublin 3` | Coastal | B–C | flood score ≤ 60 (coastal risk) |
| `Limerick City Centre` | City | C–D | check deprivation score low |
| `ZZZZZZ` | Invalid | — | HTTP 400, no crash |
| `""` (empty string) | Empty | — | HTTP 400, no crash |

---

### Acceptance Criteria

1. All 7 valid inputs return a valid `GreenScoreResult` (no 500 errors)
2. Invalid inputs return HTTP 400 with clear message
3. `A94 VP03` returns `total >= 60` and `grade !== "F"`
4. Achill Island returns `transport.score <= 40` (rural, sparse transport)
5. Limerick fixture (John's A, Limerick City in limerick-disadvantaged.json) `deprivation.score <= 20` (disadvantaged area)
6. No factor score is outside [0, 100]
7. `total` always equals `Math.round(sum of weighted factors)` (verify arithmetic)
8. `degraded: false` when all six factors return real data (in mock mode with Blackrock fixture — all data present, no fallbacks needed)
9. `degraded: true` and `degradationReasons.length > 0` when any factor falls back (test: mock Overpass returning error → walkability uses fallback 50 → degraded: true, degradationReasons includes "walkability")
10. Overpass cache: calling fetchWalkability twice with same routingKey in same server process — second call completes in < 100ms (in-memory cache hit, no HTTP request)

### Edge Case Tests (tests/e2e.test.ts, mock mode)

- Score with all six factors degraded → total = weighted sum of all fallbacks
  - 50×0.20 + 30×0.20 + 50×0.20 + 70×0.15 + 75×0.10 + 50×0.15
  - = 10 + 6 + 10 + 10.5 + 7.5 + 7.5 = 51.5 → **52, Grade D**
  - Verify: `degraded: true`, `degradationReasons.length === 6`
- Score with only transport degraded → only that fallback applies
- CFRAM returns `-1` → flood fallback (70) fires, `degraded: true`
- Overpass all three endpoints fail → walkability fallback (50) fires
- Address with commas, apostrophes, accented characters: "Sliabh Liag, Co. Donegal" — no crash

### Validation Steps
```bash
npm test

# Live smoke (manual, requires server running and all data files present):
npx tsx tests/live-smoke.ts

# Verify arithmetic for a known result:
curl -s "http://localhost:3000/api/score/A94%20VP03" | npx tsx -e "
import fs from 'fs';
const d = JSON.parse(fs.readFileSync('/dev/stdin','utf8'));
const f = d.factors;
const W = {walkability:0.20,transport:0.20,housing:0.20,flood:0.15,air:0.10,deprivation:0.15};
const computed = Object.entries(W).reduce((sum,[k,w]) => sum + f[k].score * w, 0);
const expected = d.total;
console.log('Computed:', Math.round(computed), 'Returned total:', expected);
console.assert(Math.round(computed) === expected, 'ARITHMETIC MISMATCH');
"
```

---

## Summary Table

| Bead | Focus | Key Deliverable | Tests |
|------|-------|----------------|-------|
| b1 | Foundation | Types, coordinates, proj4 setup | coordinates.test.ts |
| b2 | Data Pipeline | 4 JSON data files in data/ | Script output validation |
| b3 | Geocoding + Fetchers | 100% Eircode coverage, Overpass retry, fixtures | geocoding.test.ts |
| b4 | Scoring Engine | 6 factor scorers + composer | scoring.test.ts |
| b5 | Server + UI | Hono API + dark-theme UI | Manual curl validation |
| b6 | E2E Validation | Real Irish addresses, edge cases | e2e.test.ts + live-smoke.ts |

**Total:** ~2,500 lines of TypeScript across 20+ files, zero external paid APIs, < 5s per score.

---

## b7: UI Redesign — Make It Stunning

**Objective:** Completely redesign `public/index.html` to create a premium, screenshot-worthy interface. The current UI is functional but boring. This bead transforms it into something users would share.

**Dependencies:** b5 complete (working server + existing UI)

**Model recommendation:** Use Claude Opus 4.7 or equivalent frontier model — this is a creative design task, not a logic task.

**Files to Modify:**
- `public/index.html` — complete rewrite of the single-page app

**DO NOT modify:** `src/server.ts`, `src/types.ts`, or any backend code. The API contract stays the same.

---

### Design Brief

**Vibe:** Bloomberg terminal meets Stripe docs. Premium, dark, confident.

**Required elements:**
1. **Search** — Large input: "Enter any Irish address or Eircode..." with submit button
2. **Score ring** — Animated SVG circle (0-100) that fills on load with smooth easing. Score number in center, grade letter below.
3. **Grade display** — Big, bold, color-coded: A+=emerald, A=green, B=blue, C=amber, D=orange, F=red
4. **Factor cards** — 6 cards, each with:
   - Emoji icon (🚶 walkability, 🚌 transport, 🏠 housing, 🌊 flood, 💨 air, 📊 deprivation)
   - Factor name
   - Score (0-100) with color-coded progress bar
   - Detail text (from API `factor.detail` field)
   - Subtle "fallback" badge if `factor.fallback === true`
5. **Degradation warning** — Amber banner when `response.degraded === true` listing reasons
6. **Loading state** — Skeleton animation while waiting for API
7. **Error state** — Clear error message, retry button
8. **Footer** — "Data from Overpass, NTA GTFS, CSO Census, OPW CFRAM, EPA, Pobal HP Index"
9. **Background** — Subtle grain texture or radial gradient, not flat black

**Design rules:**
- No external CSS frameworks (no Tailwind CDN, no Bootstrap)
- No external JS libraries
- All CSS and JS embedded in the single HTML file
- Mobile-first responsive design
- Animations should be CSS-only where possible (no heavy JS animation libraries)
- Color palette: dark background (#0a0f1a), card surfaces (#141b2d), accent green (#10b981), text white (#f1f5f9)

### API Contract (DO NOT CHANGE)

**Endpoint:** `GET /api/score/:address`

**Response shape:**
```json
{
  "address": "Blackrock Dublin",
  "displayName": "Blackrock, Dún Laoghaire-Rathdown...",
  "total": 70,
  "grade": "B",
  "factors": [
    {
      "name": "Walkability",
      "weight": 0.20,
      "rawScore": 70,
      "weightedScore": 14.0,
      "fallback": false,
      "detail": "5/7 amenity categories present within 1km"
    }
  ],
  "scoredFactors": 5,
  "availableFactors": 5,
  "mock": false,
  "durationMs": 3200,
  "degraded": false,
  "degradationReasons": [],
  "computedAt": "2026-04-15T..."
}
```

### Acceptance Criteria

- `GET /` returns the redesigned HTML page
- Search form submits to `/api/score/:address` and renders results
- Score ring animates from 0 to the actual score value on load
- All 6 factors display with correct icons, scores, and detail text
- Grade letter is prominently displayed with correct color
- Loading state shows skeleton animation
- Error state shows error message with retry option
- Page is responsive (looks good on 375px mobile and 1440px desktop)
- No console errors
- No external network requests (everything self-contained)

### Test Requirements

- Visual: open in browser, search "Blackrock Dublin", verify all elements render
- Mobile: resize to 375px width, verify layout doesn't break
- Error: search "ZZZZZZ", verify error state displays
- Loading: verify skeleton animation appears during API call

### Validation Steps

```bash
# Start the server
npm start

# Open in browser
open http://localhost:3000

# Test with known address
# Enter "Blackrock Dublin" → should see animated score, 6 factor cards, footer

# Test mobile
# Open browser dev tools → responsive mode → 375px width

# Test error
# Enter "ZZZZZZ" → should see error message
```
