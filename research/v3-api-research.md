# GreenScore v3 — API Research Findings
*Research date: 2026-04-15*

## Research Status
- Overpass: ❌ Server overloaded during test — needs retry
- CSO SAPS: ✅ Found housing data by county (heating type, period built via PxStat)
- NTA GTFS: ✅ GTFS_All.zip downloadable (184MB), no API key for static data
- Pobal: ⏳ URL redirects, need to find current endpoint
- Eircode routing keys: ❌ Nominatim routing key geocoding catastrophically bad (returns Ireland's Eye for most)
- EPA WFS: ✅ Already working from v2

## 1. Overpass API (Walkability Replacement)
**Status: Server overloaded during test — endpoint `overpass-api.de` returned timeout errors**

The query structure is correct:
```
[out:json][timeout:25];
(
  node["shop"="supermarket"](around:1000,LAT,LNG);
  node["amenity"="pharmacy"](around:1000,LAT,LNG);
  node["amenity"="doctors"](around:1000,LAT,LNG);
  node["amenity"="school"](around:1000,LAT,LNG);
  node["leisure"="park"](around:1000,LAT,LNG);
  node["amenity"="cafe"](around:1000,LAT,LNG);
  node["amenity"="restaurant"](around:1000,LAT,LNG);
);
out body;
```

**Alternative endpoints:**
- `https://overpass.kumi.systems/api/interpreter` (also overloaded)
- Consider self-hosted or pre-computed for reliability

**Key advantage over Gemini:** Returns actual OSM nodes with real names, tags, coordinates. No hallucination risk. Free.

**Risk:** Public Overpass servers are frequently overloaded. For a production product, would need either caching or self-hosted instance.

## 2. NTA GTFS (Transport Replacement)
**Status: GTFS_All.zip confirmed downloadable (184MB)**

URL: `https://www.transportforireland.ie/transitData/Data/GTFS_All.zip`
- Contains: stops.txt, routes.txt, trips.txt, stop_times.txt
- **No API key needed for static GTFS download**
- NTA developer portal exists at https://developer.nationaltransport.ie/
- GTFS-RT (real-time) requires API key registration

**Strategy for GreenScore:**
- Download GTFS_All.zip once
- Parse stops.txt → all bus/rail/tram stops with lat/lng
- For any address: find stops within 500m/1km using haversine distance
- Count unique routes from stop_times.txt
- This gives EXACT transport data — no Gemini hallucination

**Key advantage:** Authoritative, complete, free, deterministic. Every bus stop, every route number, every DART station.

## 3. CSO SAPS Housing Data (BER Replacement)
**Status: PxStat API working, county-level housing data available**

### Available Table: SAP2016T6T5CTY — Heating type by county
- 31 counties × 11 heating types
- Shows: oil, gas, electricity, coal, peat, wood, LPG, other, none, not stated
- **Usable as energy profile proxy** — counties with high gas = urban, high oil = rural, high peat = western

### Missing: Census 2022 SAPS
- The 2022 Census SAPS data does NOT appear to be on PxStat yet
- 2016 data is available at Small Area level (SAP2016*)
- Need to check if 2022 version has been published elsewhere

### Period Built Data
- Traveller household data only found with "period built" — not general housing
- **Gap:** No general "period houses were built by area" found on PxStat API
- This may be available in the SAPS bulk download (CSV) rather than API

### Alternative: SEAI BER Public Register
- data.gov.ie lists "BER Research Tool" with resource ID e6b69b38-325b-4daa-baf9-dca3eb7ea3c7
- But this links to a web form, not an API
- Could potentially scrape or bulk download

## 4. Pobal HP Deprivation Index
**Status: URLs redirecting — current endpoint unclear**

- `https://www.pobal.ie/app/uploads/2023/11/SA_2016_Pobal_HP_Deprivation_Index.csv` → 301 redirect
- `https://maps.pobal.ie/WebApps/AreaProfiler/rest/services` → 301 redirect
- Need to follow redirects to find current data location
- The DLR ArcGIS server (`services.arcgis.com/NzlPQPKn5QF9v2US`) did not return Pobal-specific layers

**What we know it contains:**
- Deprivation score per Small Area (SA)
- Relative affluence/disadvantage
- Age dependency, lone parents, education levels, employment
- Available for all 18,641 Small Areas in Ireland

## 5. Eircode Routing Key Geocoding
**Status: CATASTROPHIC — Nominatim returns wrong results for most routing keys**

Test of 20 routing keys via Nominatim:
- D04 → Embassy of Japan (WRONG)
- D02 → Ireland's Eye, Howth (WRONG)
- A94 → Correct (found in OSM postcode data)
- T12 → Cork area (plausible)
- P51 → Ireland's Eye (WRONG)
- H91 → Lidl Tuam Road (close but wrong type)
- V94 → Ireland's Eye (WRONG)
- F94 → Donegal (WRONG — F94 is Mayo)
- Y35 → Ireland's Eye (WRONG)

**Success rate: ~15-20%** — completely unusable as a geocoding solution.

**Conclusion:** Must build our own routing key → centroid lookup table. Options:
1. Manually curate 139 entries from known county/town data
2. Use Google Geocoding API for unknown Eircodes ($5/1000)
3. Find OSi or An Post open data with routing key boundaries

## 6. EPA WFS (Already Working)
Confirmed working from v2. No changes needed.
- 74 current monitoring stations
- Irish Grid coordinates
- Query: `CQL_FILTER=Monitoring_Type='Current Monitoring Site'` (note: spaces not +)

## Summary: What's Ready vs What Needs Work

| Source | Status | Blocker |
|--------|--------|---------|
| Overpass (walkability) | Query ready, server overloaded | Need retry or alt endpoint |
| NTA GTFS (transport) | Downloadable, 184MB | Need to parse stops.txt + routes |
| CSO SAPS (housing) | API works, 2016 data available | 2022 not on PxStat yet |
| Pobal (deprivation) | URLs redirecting | Need to find current data |
| Eircode routing keys | Nominatim broken | Must build custom lookup |
| EPA (air quality) | ✅ Working | None |
| OPW CFRAM (flood) | ✅ Working | None |
| Nominatim (geocoding) | ✅ Working for place names | Eircode support poor |
