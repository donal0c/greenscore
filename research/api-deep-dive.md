# GreenScore API Deep Dive — Research Findings
*Research date: 2026-04-14*

---

## 1. Nominatim Geocoding

### Endpoint
```
https://nominatim.openstreetmap.org/search
```

### Authentication
None required. Must set `User-Agent` header (policy requirement). Use something like:
```
User-Agent: GreenScore/1.0 (contact@yourdomain.com)
```

### Working Request Format
```
GET https://nominatim.openstreetmap.org/search?q=Blackrock,+Dublin&format=json&limit=3&addressdetails=1&countrycodes=ie
```

Parameters:
- `q` — free-text address
- `format=json` — required for JSON output
- `addressdetails=1` — include structured address breakdown
- `limit=3` — number of results
- `countrycodes=ie` — restrict to Ireland (improves accuracy dramatically)

### Eircode Search
Eircodes work well:
```
GET https://nominatim.openstreetmap.org/search?q=A94+VP03&format=json&limit=3&addressdetails=1&countrycodes=ie
```
Returns a `type: "postcode"` result with accurate lat/lng.

### Reverse Geocoding
```
GET https://nominatim.openstreetmap.org/reverse?lat=53.3018&lon=-6.1788&format=json
```
Returns building-level detail (house number + road + suburb + town + county + postcode).

### Actual Response Examples

**Blackrock, Dublin:**
```json
{
  "place_id": 255860219,
  "lat": "53.3018639",
  "lon": "-6.1788342",
  "class": "place",
  "type": "town",
  "place_rank": 18,
  "importance": 0.444,
  "addresstype": "town",
  "name": "Blackrock",
  "display_name": "Blackrock, Dún Laoghaire-Rathdown, County Dublin, Leinster, A94 VP03, Éire / Ireland",
  "address": {
    "town": "Blackrock",
    "municipality": "Dún Laoghaire-Rathdown",
    "county": "County Dublin",
    "ISO3166-2-lvl6": "IE-D",
    "region": "Leinster",
    "postcode": "A94 VP03",
    "country": "Éire / Ireland",
    "country_code": "ie"
  }
}
```

**Ballinasloe, Galway:** Returns 2 results — a railway station (`class: "railway"`) and the town (`class: "place", type: "town"`). Always use the highest `importance` score to pick the right one, or filter by `class === "place"`.

**Dingle, Kerry:** Returns bilingual name `"Dingle / Daingean Uí Chúis"` — the Irish/English bilingual name will appear in display names for Gaeltacht areas. Handle this.

**Invalid address `xyz123`:** Returns `[]` (empty array). Safe to check `response.length === 0`.

### Rate Limits
- **1 request/second** — hard limit for free use
- **No bulk geocoding** — don't batch-request hundreds at once
- Usage policy requires User-Agent header and attribution
- For production: consider caching every geocoded address (they don't change)

### Data Quality
**Good:**
- Accurate for Irish towns, cities, suburbs
- Eircodes work reliably
- Returns county, postcode, detailed address on reverse geocode
- Handles Irish-language names

**Missing/Unreliable:**
- No Irish-specific address formats (e.g. "The Bungalow, Duntaheen Road" type addresses won't geocode)
- Rural areas may return only county-level precision
- Some townlands missing
- No BNG/Irish Grid coordinates directly — you get WGS84 (lat/lng)

### Coordinate Conversion (WGS84 → Irish Grid EPSG:29903)
For OPW flood queries you need Irish National Grid coordinates. Nominatim returns WGS84.

**Python conversion using `pyproj`:**
```python
from pyproj import Transformer
transformer = Transformer.from_crs("EPSG:4326", "EPSG:29903")
easting, northing = transformer.transform(lat, lon)
```

**Approximate manual conversion for testing:**
- Dublin (53.33°N, -6.25°E) → ~E:313000, N:234000
- Blackrock (53.30°N, -6.18°E) → ~E:321000, N:231000

**Key gotcha:** The Irish Grid uses Easting/Northing in metres. WGS84 uses decimal degrees lat/lng. They are completely different coordinate systems. Don't mix them.

### Gotchas
1. Ballinasloe returns a railway station as first result — filter by `class === "place"` or sort by `importance`
2. `countrycodes=ie` is essential — without it you'll get results from other countries
3. Postcode results have `place_rank: 25`, town results have `place_rank: 18` — lower rank = more general
4. Rate limit at 1 req/sec — build in a 1100ms delay between calls in any batch processing

---

## 2. OPW CFRAM Flood Data

### Endpoint
```
https://www.floodinfo.ie/geoserver/wfs
```

### Authentication
None required. Public WFS service.

### CRITICAL: Coordinate System
**Data is in Irish National Grid (EPSG:29903), NOT WGS84.**  
All BBOXes and filter coordinates must be in Irish Grid metres.

### Working Request Format
```
GET https://www.floodinfo.ie/geoserver/wfs
  ?service=WFS
  &version=2.0.0
  &request=GetFeature
  &typeNames=national_cfram_datasets:ex_w_h_100
  &outputFormat=application/json
  &count=100
  &CQL_FILTER=BBOX(geom,310000,230000,325000,240000)
```

The BBOX filter format: `BBOX(geom,minEasting,minNorthing,maxEasting,maxNorthing)`

### Available Layers

| Layer | Type | AEP | Description |
|---|---|---|---|
| `ex_w_h_100` | Fluvial (river) | 1% (100yr) | **Use this as primary flood risk** |
| `ex_w_h_005` | Fluvial | 0.5% | More extreme flood |
| `ex_w_h_001` | Fluvial | 0.1% | Extreme/rare flood |
| `ex_w_c_100` | Coastal | 1% | Coastal flood 100yr |
| `ex_w_c_005` | Coastal | 0.5% | Coastal flood 200yr |
| `ex_w_c_001` | Coastal | 0.1% | Coastal extreme |
| `ex_w_m_100` | Mixed (fluvial+coastal) | 1% | Combined model |

**Total feature counts (confirmed 2026-04-14):**
- ex_w_h_100: 1,246 features
- ex_w_c_100: 2,543 features
- ex_w_m_100: 2,068 features

### Actual Response Example (Dublin area, ex_w_h_100)
```json
{
  "type": "FeatureCollection",
  "totalFeatures": 242,
  "features": [
    {
      "type": "Feature",
      "id": "ex_w_h_100.fid--26d1256f_...",
      "geometry": {
        "type": "Polygon",
        "coordinates": [[[318964.99, 231235.00], [318959.99, 231235.00], ...]]
      },
      "geometry_name": "geom",
      "properties": {
        "goid": "57FAB06FCDBF57DF235CB3D9524E7383",
        "EXT_ID": "09SANWH100",
        "TypeCode": "EX",
        "RBDCode": "E",
        "UoMCode": 9,
        "ModelCode": "37",
        "SourceCode": "W",
        "AEP": 0.1,
        "Scenario": "H",
        "RunType": "D",
        "Status": "F",
        "display": true
      }
    }
  ]
}
```

**Key fields in properties:**
- `AEP` — Annual Exceedance Probability (0.1 = 1% = 100yr flood)
- `Scenario` — H=fluvial, C=coastal, M=mixed
- `display` — boolean, whether feature should be displayed (filter on this)
- Geometry is a polygon in Irish Grid coords

### Test Results

| Location | Layer | BBOX | Result |
|---|---|---|---|
| Dublin area | ex_w_h_100 | 310000,230000,325000,240000 | **242 features** ✅ |
| Blackrock | ex_w_h_100 | 319000,228500,324000,233500 | **75 features** ✅ |
| Dublin area | ex_w_c_100 | 310000,230000,325000,240000 | **186 features** ✅ |
| Enniscorthy | ex_w_h_100 | 287000,130000,307000,150000 | **0 features** |
| Enniscorthy | ex_w_c_100 | same | **0 features** |

### Data Quality

**Good:**
- Polygon data — precise flood zone boundaries, not just "risk level" flags
- Multiple return periods (1%, 0.5%, 0.1% AEP)
- Both fluvial and coastal coverage
- Free, no auth

**Missing/Unreliable:**
- **CFRAM only covers Flood Risk Areas (FRAs)** — not the entire country. Many areas have zero data (Enniscorthy returns 0 features) because they weren't modelled under CFRAM. This is NOT an error — it means "no significant flood risk area identified here."
- Coordinate system mismatch requires conversion from WGS84
- No confidence levels or uncertainty bounds on polygons
- Data last updated ~2019 (doesn't reflect climate change projections)

### Edge Cases
- **No features returned = not in a flood zone** — treat 0 features as "no flood risk identified" 
- **Rural areas**: Most rural Ireland has no CFRAM coverage. 0 features is expected.
- **Coastal towns not on CFRAM**: Some coastal towns may not have coastal flood maps (only major settlements were modelled)

### Scoring Logic
```
// Check if a point falls in any flood polygon
// Strategy: query with small BBOX (~500m radius) around the point
// If totalFeatures > 0 → flood risk identified

const bbox = `${easting-500},${northing-500},${easting+500},${northing+500}`;
const url = `...&CQL_FILTER=BBOX(geom,${bbox})`;
// Check both ex_w_h_100 (fluvial) and ex_w_c_100 (coastal)
```

### Gotchas
1. Must convert lat/lng → Irish Grid before querying (use pyproj or proj4)
2. 0 features ≠ error — it means "not in a designated flood zone"
3. Large BBOXes (e.g. 20km x 20km) can return thousands of features — use tight BBOX for point-in-polygon style queries
4. `count` parameter limits features returned, but `totalFeatures` shows total matches — if totalFeatures > count, the point IS in a flood zone even though you're paginating
5. `display: false` features exist but shouldn't be shown to users (filter them out)

---

## 3. Gemini Maps Grounding — Walkability

### Setup
```typescript
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  vertexai: true,
  project: "your-gcp-project",
  location: "global",
});

const response = await ai.models.generateContent({
  model: "gemini-2.5-flash",
  contents: [{ role: "user", parts: [{ text: prompt }] }],
  config: {
    tools: [{ googleMaps: {} } as any],
    temperature: 0.1,
  },
});
```

Auth: `GOOGLE_APPLICATION_CREDENTIALS=/path/to/your/service-account.json`  
Note: `tools: [{ googleMaps: {} }]` — the type cast `as any` is needed due to SDK typings.

### Best Prompt Pattern
```
For the address "{address}" in Ireland, list all walkable amenities within 1km. 
Include supermarkets, schools, parks, pharmacies, cafes/restaurants, healthcare, gyms. 
For each category give count and names. 
Return as JSON: {
  address, supermarkets:[], schools:[], parks:[], 
  pharmacies:[], cafes_restaurants:[], healthcare:[], gyms:[], walkability_score:0-10
}
```

### Test Results — Urban: Blackrock, Dublin
```json
{
  "supermarkets": ["SuperValu", "Centra Blackrock", "Asian Foods Blackrock"],
  "schools": ["Carysfort National School", "Blackrock College", ...7 total],
  "parks": ["Blackrock Park", "Rockfield Park", "Blackrock Playground", "Carysfort Park Playground"],
  "pharmacies": ["McCabes Pharmacy", "Macken's Pharmacy", "Quigley's", "Pure Pharmacy", "Boots (Frascati)", ...7 total],
  "cafes_restaurants": [...27 named places],
  "healthcare": ["Blackrock Clinic"],
  "gyms": ["First Class Fitness", "Educogym Blackrock", "Elite Gym", ...5 total],
  "walkability_score": 54
}
```
**Grounding: YES** — confirmed via groundingMetadata in response.

### Test Results — Suburban: Maynooth, County Kildare
```json
{
  "supermarkets": ["Tesco Extra", "Casey/Nally's SuperValu", "ALDI", "Centra", "Spar", "Londis", "Dunnes Stores", "Food Plus"],
  "schools": ["Presentation Girls School", "Maynooth Boys' NS", "Maynooth University", "St Patrick's Pontifical University", ...11 total],
  "parks": ["Maynooth Playground", "Lyreen Park", "Royal Canal Greenway", ...7 total],
  "pharmacies": [],
  "cafes_restaurants": [],
  "healthcare": [],
  "gyms": [],
  "walkability_score": 27
}
```
**Note:** Inconsistent — supermarkets and schools well populated but pharmacies/cafes/healthcare returned empty. This is a hallucination/inconsistency in the data retrieval. Maynooth has plenty of cafes.

### Test Results — Rural: Dingle, County Kerry
```json
{
  "supermarkets": ["Garvey's SuperValu", "Morans Supermarket", "Lidl", "Centra", "Sheehy's Spar"],
  "schools": ["Pobalscoil Chorca Dhuibhne", "Dingle Cookery School"],
  "parks": ["Dingle Town Park", "Dingle Community Playground", "Dingle Outdoor Exercise Park"],
  "pharmacies": ["Grogan's Pharmacy", "Walsh's Pharmacy", "O'Keeffe's Pharmacy"],
  "cafes_restaurants": [...33 named restaurants!],
  "walkability_score": 92
}
```
**Note:** Walkability score of 92 for a rural Kerry town is clearly inflated. The score is unreliable — don't use it directly.

### Data Quality Assessment

**Good:**
- Named amenities are largely accurate (spot-checked against Google Maps)
- Grounding metadata confirms Maps API is being used
- Works for all location types (urban, suburban, rural)
- Returns plausible business names

**Unreliable:**
- **Walkability score is inconsistent and can't be trusted** — Dingle got 92, Blackrock got 54
- **Category completeness varies** — Maynooth pharmacies/cafes returned empty despite them existing
- **No distance data** — can't verify anything is actually within 1km
- **Inconsistency between calls** — same query can return different results
- **Not parseable as strict JSON** — responses come back as markdown code blocks wrapping JSON

### JSON Parsing Note
Responses come back like:
```
```json
{...actual json...}
```
```
Must strip the markdown fences before parsing:
```typescript
const text = response.candidates?.[0]?.content?.parts?.[0]?.text || "";
const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/);
const data = jsonMatch ? JSON.parse(jsonMatch[1]) : null;
```

### Recommended Scoring Strategy
Don't use Gemini's walkability_score. Instead, count categories:
- Count how many categories have ≥1 result
- Weight by category (supermarket > gym)
- Add bonus for proximity signals in place names

---

## 4. Gemini Maps Grounding — Public Transport

### Setup
Same as walkability. Same tools config.

### Best Prompt Pattern
```
For the address "{address}" in Ireland, what public transport options exist within 500m? 
List bus routes with route numbers, train/DART stations, Luas stops. 
Return as JSON: {
  bus_routes: [{route: string, stops: string[]}], 
  train_stations: [{name: string, type: string, lines: string[]}], 
  luas_stops: string[], 
  transport_score: number
}
```

### Test Results — Dublin: Blackrock
```json
{
  "bus_routes": [
    {
      "route": "Multiple routes available",
      "stops": ["Blackrock Park, stop 3032", "Blackrock Station, stop 3085", ...]
    }
  ],
  "train_stations": [
    {"name": "Blackrock", "type": "DART Station", "lines": ["DART Line"]},
    {"name": "Seapoint", "type": "DART Station", "lines": ["DART Line"]},
    {"name": "Booterstown", "type": "DART Station", "lines": ["DART Line"]}
  ],
  "luas_stops": [],
  "transport_score": 8
}
```
**Critical issue: Bus routes come back as "Multiple routes available" instead of actual route numbers (e.g. 46A, 7, 7B).** DART stations are correct and well-detailed.

### Test Results — Galway City
Response returned prose paragraph, NOT JSON. Gemini described transport options in text rather than structured output. This is a **consistency failure** — sometimes returns JSON, sometimes prose.

### Test Results — Dingle, County Kerry
```json
{
  "bus_routes": [
    {"route": "General Bus Stop (Route information not available from search)", "stops": ["..."]}
  ],
  "train_stations": [],
  "luas_stops": [],
  "transport_score": 1
}
```
Correctly identifies no train/Luas. Bus route numbers not available.

### Data Quality Assessment

**Good:**
- DART station detection is reliable and accurate (correct station names, correct type)
- Rural areas correctly show low transport scores
- Luas detection works for Luas areas (untested here but expected to work)
- Has grounding — Maps data is being used

**Unreliable/Missing:**
- **Bus route numbers are the main gap** — returns "Multiple routes available" or generic descriptions instead of actual Translink/Dublin Bus route numbers
- **Galway returned prose not JSON** — need robust fallback for non-JSON responses
- **No frequency or timetable data** — just names of stops
- **500m radius is not enforced** — stations listed may be further away

### Recommendation
For transport scoring:
- **DART/train**: Reliable. If any train_station is detected → high transport score boost
- **Bus**: Treat as binary (yes/no) rather than trying to use route numbers. If bus_routes array is non-empty and not just "General Bus Stop", give partial credit
- **Galway-style prose responses**: Parse text for station/route keywords as fallback

---

## 5. Gemini Search Grounding — BER/Energy Data

### Setup
```typescript
config: {
  tools: [{ googleSearch: {} } as any],
  temperature: 0.1,
}
```
Same SDK, different tool.

### SEAI BER Research Tool — data.gov.ie Resource
**The resource ID `e6b69b38-325b-4daa-baf9-dca3eb7ea3c7` is NOT an API endpoint.**  
The data.gov.ie record for this resource points to:
```
https://ndber.seai.ie/BERResearchTool/ber/search.aspx
```
This is a web form, not a REST API. There is no public SEAI BER JSON API for per-address queries.

**SEAI NDBER API attempts:**
- `GET https://ndber.seai.ie/BERResearchTool/api/ber?countyname=Dublin` → 404
- The tool is an ASP.NET web form — only accessible via browser/scraping
- No documented REST API

**Alternative SEAI data sources:**
- CSO quarterly BER reports — national statistics only
- SEAI BER Research Tool — bulk download as Excel (requires form submission)
- No per-address API exists

### Gemini Search Results — National BER Statistics
```json
{
  "area": "Ireland national",
  "avg_ber_rating": "C2",
  "pct_a_b_rated": 31,
  "national_stats_available": true,
  "data_notes": "The average BER rating of C2 is based on CSO data from 1.6 million assessments of Irish homes from 2009-2024. 15% received A rating, 16% B rating. SEAI publishes through BER Research Tool and National BER Register. CSO publishes quarterly Domestic Building Energy Rating reports."
}
```

**Sources returned (via groundingChunks):** Vertex AI grounding redirect URLs (opaque — can't inspect the underlying source).

```json
{
  "area": "Dublin City, Ireland",
  "avg_ber_rating": "C (national inference)",
  "pct_a_b_rated": 32,
  "data_notes": "Dublin County: 26% A-rated in Q2 2025 (above national average). Dublin 18: 42% A-rated. Dublin 13: 31% A-rated. Dublin 20: 28% A-rated. National A+B combined: ~32%."
}
```

### Key Statistics Found
- **National average BER: C2**
- **% A or B rated nationally: ~31%** (15% A + 16% B, as of Q2 2025 CSO data)
- **Dublin County: 26% A-rated** (higher than national average)
- **1.6 million BER assessments in database** (2009–2024)
- **No county-by-county API** — only available as bulk download or via CSO statistics

### Recommendation for GreenScore
**Don't use per-address BER lookup** — no public API exists.  
Instead, use **routing key (first 3 chars of Eircode) as a proxy for area-level BER:**
- Dublin routing keys (D01–D24, D6W etc.) → well-documented BER distribution via CSO
- Could scrape CSO quarterly report PDFs for county-level stats
- Or use Gemini Search as done here — gives reasonable national/county estimates

**Alternative approach:** Use the property type + build year (from Nominatim or another source) as BER proxy. Newer builds = better BER. Pre-1980 = likely D or E.

---

## 6. Air Quality — EPA + Monitoring Stations

### Primary: EPA GIS WFS Endpoint
```
https://gis.epa.ie/geoserver/EPA/ows?service=WFS&version=2.0.0&request=GetFeature
  &typeNames=EPA:AIR_MonitoringSites
  &outputFormat=application/json
  &count=100
  &CQL_FILTER=Monitoring_Type='Current+Monitoring+Site'
```

### Authentication
None required. Public WFS.

### Actual Response Shape (example stations)
```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "geometry": {"type": "MultiPoint", "coordinates": [[133386.5504, 177337.987]]},
      "properties": {
        "Station_Name": "Ennis",
        "Station_Code": "CE01",
        "Eionet_Code": "IE0137A",
        "Monitoring_Type": "Current Monitoring Site",
        "Easting": 133386.5504,
        "Northing": 177337.987,
        "Area_Classification": "Suburban",
        "Station_Classification": "Background",
        "Start_Date": "2009-03-09T00:00:00Z",
        "Finish_Date": null,
        "Parameter_1": "PM10, PM2.5",
        "URL": "https://airquality.ie/station/EPA-25"
      }
    }
  ]
}
```

**Coordinates: Irish National Grid (Easting/Northing)** — same as OPW flood data.

### Coverage — 74 Current Monitoring Stations (as of 2026-04-14)

Key stations:

| Station | Code | Easting | Northing | Measures |
|---|---|---|---|---|
| Ballyfermot | D1 | 309839 | 233454 | PM10, PM2.5 |
| Blanchardstown | D11 | 308558 | 238461 | PM10, PM2.5 |
| Dun Laoghaire | D13 | 324629 | 227787 | PM10, PM2.5 |
| Rathmines | D8 | 315519 | 231570 | PM10, PM2.5 |
| Ringsend | D16 | 318998 | 233873 | PM10, PM2.5 |
| Phoenix Park | D7 | 310018 | 236184 | PM10, PM2.5 |
| Cork UCC | CK07 | 166573 | 72035 | PM2.5 |
| Heatherton Park | CK3 | 168572 | 70002 | PM10, PM2.5 |
| Malin Head | DL2 | 241943 | 458565 | Ozone (rural) |
| Mace Head | GY4 | 73209 | 232224 | Ozone (rural) |
| Valentia | KY2 | 45998 | 78579 | Ozone (rural) |
| Tralee | KY3 | 84133 | 114129 | PM10, PM2.5 |
| Enniscorthy | WX3 | 297138 | 139702 | PM10, PM2.5 |

### Coverage Gaps
- **No station in Kerry near Dingle** — nearest is Tralee (KY3) or Valentia (KY2, ozone only)
- **No station in large parts of the west** — Galway has 3 stations (Rahoon, Eyre Square, Briarhill)
- **Rural Ireland largely uncovered** by PM monitoring
- **74 current stations** across Ireland — reasonable density for cities, sparse for rural

### airquality.ie Website Endpoints (No Direct Data API)

The airquality.ie site exposes these PHP endpoints but **none return station-level JSON data**:

| Endpoint | Returns |
|---|---|
| `/assets/php/get-nowcast.php` | AQIH map image URLs only (PNG images, not data) |
| `/assets/php/get-forecasts.php` | Daily forecast image URLs (PNG maps for AQIH, NO2, O3, PM10, PM2.5) |
| `/assets/php/get-monitors.php` | Empty response (returns 9 bytes, apparently blocked) |
| `/assets/php/generate-map-popup.php` | Empty/403 |

**The site is entirely image-based** — all AQIH data is rendered as PNG maps, not JSON. There is no JSON API for current readings.

**get-forecasts.php example:**
```json
{
  "20260414": {
    "aqih": {"url": "https://epa-vito-outputs.s3.eu-west-1.amazonaws.com/production/fc_20260414_aqih-20260414.png"},
    "no2_m1": {"url": "..."},
    "o3_m8": {"url": "..."},
    "pm10_da": {"url": "..."},
    "pm25_da": {"url": "..."}
  }
}
```
These are forecast image maps — not usable for per-address readings.

### Recommended Approach: Nearest Station Distance-Based Score

Since there's no real-time data API, use the **station list from EPA WFS** to:
1. Get all 74 current monitoring stations (with Irish Grid coords)
2. Find the nearest station to the address (convert address to Irish Grid)
3. Use distance + station classification as proxy for air quality

**Scoring logic:**
```
If nearest station within 5km → use as strong signal
If nearest station 5-20km → use as medium signal  
If nearest station >20km → use national baseline

Station_Classification:
  "Background" = general area quality (most stations)
  "Urban" = city centre (higher pollution expected)
  "Rural" = clean baseline

Area_Classification:
  "Urban" → score lower (more pollution typical)
  "Suburban" → middle
  "Rural" → score higher (cleaner air typical)
```

### Gemini Search for Air Quality Context

Gemini Search grounding can supplement: *"What is the typical air quality in Dingle, County Kerry?"* — returns qualitative descriptions (rural, Atlantic, generally clean).

But **not reliable for precise readings** — use as a last resort / supplementary signal.

### Other Available EPA Layers
From `gis.epa.ie/geoserver/EPA/ows`:
- `EPA:AIR_EMEP_MONITORINGSITES` — European monitoring network stations
- `EPA:AIR_Zones` — Air quality management zones
- `EPA:AIR_PM` — PM data layer
- `EPA:AIR_NO` — NO2 data layer

---

## Summary — Recommended Architecture

| Factor | Data Source | Reliability | Notes |
|---|---|---|---|
| **Geocoding** | Nominatim | ✅ High | Free, 1 req/sec limit, cache results |
| **Flood Risk** | OPW CFRAM WFS | ✅ High | Exact polygons, Irish Grid, 0 features = no risk |
| **Walkability** | Gemini Maps | ⚠️ Medium | Named places accurate, scores unreliable, inconsistent coverage |
| **Transport** | Gemini Maps | ⚠️ Medium | DART accurate, bus route numbers unreliable |
| **BER/Energy** | Gemini Search (national stats) | ⚠️ Medium | No per-address API. Use area/routing key proxy |
| **Air Quality** | EPA WFS (station list) | ✅ High | 74 stations, distance-based scoring |

### Coordinate System Summary
- **Nominatim returns**: WGS84 (lat/lng decimal degrees)
- **OPW CFRAM uses**: Irish National Grid EPSG:29903 (Easting/Northing metres)
- **EPA AIR_MonitoringSites uses**: Irish National Grid EPSG:29903
- **Conversion required**: `pyproj` or `proj4` for lat/lng → Irish Grid

### Key Surprises / Gotchas Found
1. **CFRAM has no data for many areas** — Enniscorthy returns 0 flood features. This is correct, not a bug. Treat 0 as "no flood zone designation."
2. **SEAI BER has no public JSON API** — the data.gov.ie resource ID links to a web form
3. **airquality.ie has no JSON API** — all data is served as PNG map images
4. **Gemini walkability scores are inconsistent** — Dingle (rural) scored 92, Blackrock (urban) scored 54. Build your own score from category counts
5. **Gemini bus route numbers are unreliable** — returns generic text instead of actual route numbers
6. **Nominatim returns railway station as top result** for Ballinasloe — filter by `class === "place"` or use `importance` ranking
7. **Gemini occasionally returns prose instead of JSON** — must handle non-JSON responses gracefully
8. **Irish language place names** appear in Gaeltacht areas — Dingle returns "Dingle / Daingean Uí Chúis"
