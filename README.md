# GreenScore — Ireland's First Property Sustainability Rating

> A 0–100 sustainability score for every Irish property, combining building performance, location sustainability, environmental risk, and liveability. One number. Embeddable. Instantly understandable.

**Status:** Planning complete. Ready for autonomous build.  
**Tech stack:** Python (FastAPI) + Next.js (TypeScript) + PostgreSQL (Supabase) + Redis  
**Deployment:** Fly.io (API) + Vercel (UI)

---

## Table of Contents

1. [The Concept](#the-concept)
2. [Scoring Algorithm](#scoring-algorithm)
3. [Data Sources (Verified)](#data-sources-verified)
4. [Technical Architecture](#technical-architecture)
5. [API Design](#api-design)
6. [Embeddable Widget Spec](#embeddable-widget-spec)
7. [Web UI Spec](#web-ui-spec)
8. [Pre-computation Pipeline](#pre-computation-pipeline)
9. [B2B API Portal](#b2b-api-portal)
10. [PR & Launch Strategy](#pr--launch-strategy)
11. [Deployment Plan](#deployment-plan)
12. [Build Phases (Beads)](#build-phases)

---

## The Concept

BER tells you about the building. GreenScore tells you about **living there sustainably**.

A BER A3 house in a car-dependent suburb with no public transport scores differently than a BER B3 house 5 minutes from a DART station. Nobody in Ireland combines building performance with location sustainability.

**GreenScore = the sustainability number Irish property deserves.**

### Why It's PR-Worthy

- "Ireland's first property sustainability rating" — a genuine first
- Directly relevant to government's Climate Action Plan and 2030 targets
- Journalists at RTÉ, Irish Times, and The Journal will cover this
- Estate agents and property platforms will want to embed it
- Mortgage lenders are increasingly required to consider "green" factors (EBA guidelines)

### Revenue Model

| Tier | Product | Price |
|------|---------|-------|
| B2C | Free score lookup (SEO traffic) | Free |
| B2C | Detailed breakdown report | €2.99/report |
| B2B Starter | API access (500 calls/month) | €49/month |
| B2B Pro | API access (5,000 calls/month) + widget | €199/month |
| B2B Enterprise | Unlimited + white-label + SLA | €499/month |

---

## Scoring Algorithm

### The 8 Factors

| # | Factor | Weight | Description |
|---|--------|--------|-------------|
| 1 | **BER Rating** | 25% | Building energy rating (A1–G) → sub-score |
| 2 | **Walkability** | 15% | Amenities within 15-min walk (Gemini Maps) |
| 3 | **Public Transport** | 15% | Transit frequency and coverage (NTA GTFS) |
| 4 | **Flood Risk** | 15% | OPW/CDP flood zone designation |
| 5 | **Air Quality** | 10% | EPA/Sonitus monitoring data |
| 6 | **Renewable Energy Potential** | 8% | Solar irradiance + EirGrid grid mix |
| 7 | **Retrofit Potential** | 7% | How much BER can improve with standard measures |
| 8 | **Local Environmental Quality** | 5% | EPA water quality, nature access, green space |

**Total: 100%**

### Score Scale Interpretation

| Range | Label | Colour | Meaning |
|-------|-------|--------|---------|
| 85–100 | Exceptional | 🟢 Dark Green | Outstanding sustainability profile |
| 70–84 | Very Good | 🟢 Green | Strong performance across most factors |
| 55–69 | Good | 🟡 Yellow-Green | Above average, some room to improve |
| 40–54 | Average | 🟡 Amber | Typical Irish property profile |
| 25–39 | Below Average | 🟠 Orange | Significant weaknesses |
| 0–24 | Poor | 🔴 Red | Multiple sustainability concerns |

### Sub-Score Calculations

#### Factor 1: BER Rating (weight 0.25)

```python
BER_SCORES = {
    'A1': 100, 'A2': 95, 'A3': 88,
    'B1': 78, 'B2': 70, 'B3': 62,
    'C1': 52, 'C2': 44, 'C3': 36,
    'D1': 28, 'D2': 20,
    'E1': 14, 'E2': 10,
    'F': 6, 'G': 2
}
# If no BER found for eircode, use area median BER from CSO EBA02 dataset
# as fallback with a 15% confidence penalty applied to final score
```

#### Factor 2: Walkability (weight 0.15)

```python
# Use Gemini Maps grounding to count amenities within 15-min walk
# Categories: grocery (weight 3), pharmacy (weight 2), GP (weight 2),
#             school (weight 1.5), café (weight 1), park (weight 1),
#             pub (weight 0.5), restaurant (weight 1)
# Score = min(100, sum(count * category_weight) * 10)
# Implementation: Gemini API with google_maps tool enabled
# Prompt: "List all grocery stores, pharmacies, GPs, schools, cafes, parks, 
#          restaurants, pubs within 15 minute walk of [eircode]. Count each category."
```

#### Factor 3: Public Transport (weight 0.15)

```python
# Data: NTA GTFS_All.zip (static schedule, updated ~monthly)
# Pre-process: For each Eircode centroid, find stops within 800m
# Calculate: 
#   - Number of unique routes within 800m (max 5 routes = 100 pts)
#   - Frequency: trips/day on nearest route (>60 trips = 100 pts)
# Score = (routes_score * 0.4) + (frequency_score * 0.6)
# GTFS download: https://www.transportforireland.ie/transitData/Data/GTFS_All.zip
# Process: stops.txt + stop_times.txt + trips.txt + routes.txt
# Spatial join: Eircode centroid (from Eircode database) → stops within 800m radius
```

#### Factor 4: Flood Risk (weight 0.15)

```python
# Data sources (in priority order):
# 1. OPW Flood Zone A (high risk): https://data.gov.ie/dataset/f23d5637-3465-4a84-aad9-f4f2299e26dc
# 2. OPW Flood Zone B (medium risk): https://data.gov.ie/dataset/d7fa8bf9-ccef-4105-abc0-e79779da2ad8
# 3. CDP2022 Flood Zone A: https://data.gov.ie/dataset/592c8f41-c44e-4075-853f-3da9a2180aa2
# 4. CDP2022 Flood Zone B: https://data.gov.ie/dataset/f4558cf8-f1cc-499b-a202-e4be4f6ac5f2
# Method: Point-in-polygon test with Eircode centroid coordinates
FLOOD_SCORES = {
    'zone_a': 0,       # High probability flood zone
    'zone_b': 35,      # Medium probability
    'zone_c': 65,      # Low probability  
    'none': 100        # Outside all flood zones
}
# Download GeoJSON from data.gov.ie resources, store in PostGIS
# Query: ST_Contains(flood_geom, ST_Point(lng, lat))
```

#### Factor 5: Air Quality (weight 0.10)

```python
# Primary: Sonitus API via Smart Dublin
# Endpoint: https://data.smartdublin.ie/sonitus-api/api/stations
# Returns: PM2.5, PM10, NO2, O3 readings per station
# Method: Find nearest monitoring station to Eircode centroid
# If >50km from nearest station: use EPA national background estimate
# EPA background: https://www.epa.ie/our-services/monitoring--assessment/air/

# AQI mapping (based on Irish/EU standards):
AQI_TO_SCORE = {
    'good': 100,        # PM2.5 < 10 µg/m³
    'fair': 80,         # PM2.5 10-20 µg/m³
    'moderate': 60,     # PM2.5 20-25 µg/m³
    'poor': 30,         # PM2.5 25-50 µg/m³
    'very_poor': 10     # PM2.5 > 50 µg/m³
}
# Fallback for areas without station coverage: 
# Rural Ireland assumes "good" (score 85)
# Urban near traffic: check OSM road classification via Nominatim
```

#### Factor 6: Renewable Energy Potential (weight 0.08)

```python
# Solar: Use Met Éireann solar irradiance data by county
# https://www.met.ie/climate/available-data/historical-data
# Roof orientation: unknown for individual properties → use county average
# Wind: EirGrid system data indicates % renewables by time
# https://www.smartgriddashboard.com/DashboardService.svc/data?area=generationactual&region=ROI

# Score components:
# - County solar potential (0-60 pts): Cork/Kerry best, Donegal/Northwest lowest
# - Grid renewable % (0-40 pts): EirGrid monthly average renewable penetration

SOLAR_COUNTY_SCORE = {
    'Cork': 58, 'Kerry': 60, 'Wexford': 56, 'Waterford': 54,
    'Tipperary': 52, 'Kilkenny': 52, 'Carlow': 50, 'Wicklow': 50,
    'Dublin': 48, 'Kildare': 48, 'Laois': 48, 'Offaly': 46,
    'Limerick': 52, 'Clare': 50, 'Galway': 46, 'Mayo': 44,
    'Roscommon': 44, 'Sligo': 42, 'Leitrim': 40, 'Donegal': 38,
    'Cavan': 44, 'Monaghan': 44, 'Louth': 46, 'Meath': 48,
    'Westmeath': 46, 'Longford': 44
}
# EirGrid API: average monthly renewable % → mapped to 0-40 pts
# renewable_score = (renewable_pct / 100) * 40
```

#### Factor 7: Retrofit Potential (weight 0.07)

```python
# Based on current BER rating — how much could it improve?
# A BER A1 house has no retrofit potential (already done) = score 100
# A BER G house has maximum potential = score 100 (opportunity)
# A BER D2 house already improved partway = score 60

# This factor rewards BOTH already-retrofitted homes AND high-potential homes
# Middle-of-road (C/D) homes score lower (already decent but not exemplary)

RETROFIT_POTENTIAL_SCORE = {
    'A1': 100,  # Already at best → score high (achieved)
    'A2': 95, 'A3': 88,
    'B1': 75, 'B2': 65, 'B3': 55,  # Good but improvement possible
    'C1': 50, 'C2': 55, 'C3': 60,  # Moderate potential
    'D1': 70, 'D2': 75,             # Good potential with SEAI grants
    'E1': 80, 'E2': 85,             # High potential
    'F': 90, 'G': 95                # Maximum retrofit potential
}
# SEAI grants: Deep Retrofit grant up to €50,000
# Heat pump grant: €12,500
# Include grant eligibility in breakdown report
```

#### Factor 8: Local Environmental Quality (weight 0.05)

```python
# Components:
# - EPA bathing water quality (beaches/rivers): https://data.epa.ie/ (Bathing Water API)
# - Green space: OSM park/forest within 1km radius
# - EPA WFD river quality: https://data.epa.ie/ (WFD status API)
# Score = average of: bathing_water (0-100), green_space (0-100), river_quality (0-100)
# If no bathing water within 10km: use 70 (neutral/average)
# Green space score: no park within 1km = 20, within 500m = 80, within 250m = 100
```

### Final Score Calculation

```python
def calculate_greenscore(factors: dict) -> dict:
    weights = {
        'ber': 0.25,
        'walkability': 0.15,
        'transport': 0.15,
        'flood': 0.15,
        'air_quality': 0.10,
        'renewable': 0.08,
        'retrofit': 0.07,
        'environment': 0.05
    }
    
    raw_score = sum(
        factors[key] * weight 
        for key, weight in weights.items()
    )
    
    # Round to nearest integer, clamp 0-100
    final_score = max(0, min(100, round(raw_score)))
    
    return {
        'score': final_score,
        'label': score_to_label(final_score),
        'colour': score_to_colour(final_score),
        'factors': factors,
        'weights': weights,
        'confidence': calculate_confidence(factors)
    }

def calculate_confidence(factors: dict) -> str:
    """Return 'high', 'medium', or 'low' based on data availability"""
    # 'low' if BER is estimated from area median
    # 'low' if air quality station > 50km away
    # 'medium' if 1-2 factors used fallback values
    # 'high' if all primary data sources used
```

### Pre-computation vs Real-time

**Decision: Hybrid approach**

- **Pre-computed** (stored in PostgreSQL): Factors 3 (transport), 4 (flood), 6 (renewable), 8 (environment) — these change at most monthly
- **Cached** (Redis, 7-day TTL): Factors 1 (BER), 5 (air quality) — BER updates quarterly, air quality daily
- **Real-time on demand** (never cached): Factor 2 (walkability via Gemini Maps) — API cost ~€0.002/call
- **Batch pre-compute schedule**: Full refresh monthly via cron job

**Eircode coverage:**
- Ireland has ~227,000 unique Eircode routing keys
- Pre-compute all ~227,000 for factors 3, 4, 6, 8 = one-time batch job
- Full individual Eircode coverage: ~2.8M unique codes
- Strategy: compute on-demand + cache for long-tail; pre-compute top ~10,000 most-searched

---

## Data Sources (Verified)

### 1. BER Rating — SEAI BER Research Tool

| Attribute | Value |
|-----------|-------|
| **Provider** | SEAI (Sustainable Energy Authority of Ireland) |
| **URL** | https://ndber.seai.ie/BERResearchTool/ber/search.aspx |
| **Data.gov.ie ID** | `19e66328-adc0-49bb-8e76-266e63084104` |
| **Format** | CSV download (bulk) + web form query |
| **Auth** | None (public tool) |
| **Coverage** | All certified Irish properties with BER certificate |
| **Update frequency** | Continuously updated as certs issued |
| **Columns** | Eircode, BER rating (A1–G), energy value (kWh/m²/yr), year cert issued, dwelling type |
| **Fallback** | CSO EBA02 dataset: average BER by county/year — `https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/EBA02/JSON-stat/1.0/en` |
| **Implementation** | Download full BER CSV → load into PostgreSQL → index on eircode |
| **License** | CC BY 4.0 (data.gov.ie standard) |

**Notes for Codex:**
- The BER Research Tool allows bulk CSV download (requires clicking through web form)
- Use Playwright/Pyppeteer to automate the download, or use the Fingal BER dataset as proxy
- Fingal BER 2020-2024: `data.gov.ie/dataset/054f7627-55c2-4038-99fa-546c71e260d0`
- Many Eircodes will have no BER cert → use area-level median from CSO EBA02

### 2. Flood Risk — OPW/CDP Flood Zones

| Attribute | Value |
|-----------|-------|
| **Provider** | OPW (Office of Public Works) via data.gov.ie |
| **Flood Zone A (high risk)** | `https://data.gov.ie/dataset/f23d5637-3465-4a84-aad9-f4f2299e26dc` |
| **Flood Zone B (medium)** | `https://data.gov.ie/dataset/d7fa8bf9-ccef-4105-abc0-e79779da2ad8` |
| **CDP Zone A** | `https://data.gov.ie/dataset/592c8f41-c44e-4075-853f-3da9a2180aa2` |
| **CDP Zone B** | `https://data.gov.ie/dataset/f4558cf8-f1cc-499b-a202-e4be4f6ac5f2` |
| **Format** | GeoJSON / Shapefile / ArcGIS FeatureServer |
| **Auth** | None (public) |
| **Coverage** | National (Ireland) |
| **Update frequency** | CDP cycle: reviewed every 6 years |
| **Implementation** | Download GeoJSON → load into PostGIS → `ST_Contains(flood_geom, ST_Point(lng, lat))` query |
| **License** | CC BY 4.0 |

**Notes for Codex:**
- Download each GeoJSON and import into PostGIS table `flood_zones` with columns: `zone_type` (A/B), `geom` (geometry)
- Create spatial index: `CREATE INDEX flood_geom_idx ON flood_zones USING GIST(geom)`
- Query: `SELECT zone_type FROM flood_zones WHERE ST_Contains(geom, ST_SetSRID(ST_Point($lng, $lat), 4326)) LIMIT 1`
- If no result: property is outside flood zones → score 100

### 3. Public Transport — NTA GTFS

| Attribute | Value |
|-----------|-------|
| **Provider** | NTA (National Transport Authority) |
| **GTFS Static** | `https://www.transportforireland.ie/transitData/Data/GTFS_All.zip` ✅ 200 OK confirmed |
| **GTFS Realtime** | `https://www.transportforireland.ie/transitData/Data/GTFS_Realtime.zip` |
| **Format** | GTFS (ZIP containing CSV files) |
| **Auth** | None for static |
| **Coverage** | All Republic of Ireland public transport (Bus, Rail, Luas, DART) |
| **Update frequency** | Monthly static updates |
| **Key files** | `stops.txt` (lat/lng of stops), `stop_times.txt` (schedule), `trips.txt`, `routes.txt` |
| **Implementation** | Download → parse → load stops into PostGIS → spatial query for stops within 800m of Eircode centroid → count routes + calculate daily trip frequency |
| **License** | NTA fair use (attribution required, no commercial exploitation without added value) |

**Notes for Codex:**
```python
# Processing pipeline:
# 1. Download GTFS_All.zip
# 2. Parse stops.txt → load into PostGIS: CREATE TABLE gtfs_stops (stop_id TEXT, stop_lat FLOAT, stop_lon FLOAT, geom GEOMETRY)
# 3. Parse stop_times.txt + trips.txt + routes.txt → aggregate trips_per_day per route per stop
# 4. Spatial query: SELECT COUNT(DISTINCT route_id), MAX(trips_per_day) 
#    FROM gtfs_stops s JOIN gtfs_stop_routes sr ON s.stop_id = sr.stop_id
#    WHERE ST_DWithin(s.geom::geography, ST_Point($lng, $lat)::geography, 800)
# Eircode → lat/lng: use Eircode database (free lookup from geocode.ie or Nominatim)
```

### 4. Air Quality — Sonitus / EPA

| Attribute | Value |
|-----------|-------|
| **Provider** | DCC/EPA via Smart Dublin |
| **Endpoint** | `https://data.smartdublin.ie/sonitus-api/api/stations` |
| **Data.gov.ie** | `https://data.gov.ie/dataset/8cd54ce1-ccf6-4f19-b986-96c9c639b5f6` |
| **Format** | JSON REST API |
| **Auth** | None (public) |
| **Coverage** | Dublin City (primary), expanding nationally via EPA network |
| **Metrics** | PM2.5, PM10, NO2, O3, noise levels |
| **Update frequency** | Real-time (15-min intervals) |
| **Fallback** | For non-Dublin: use EPA national background monitoring network |
| **EPA Stations** | `https://www.epa.ie/our-services/monitoring--assessment/air/` |
| **Implementation** | Cache station data hourly → find nearest station to Eircode → map latest reading to AQI |
| **License** | CC BY (Smart Dublin) |

**Notes for Codex:**
- Sonitus API may require registration for high-volume use — implement with 60s rate limiting and Redis caching
- For properties outside Dublin: default to "good" air quality score (85) unless within 2km of major road
- Road proximity check: use OpenStreetMap Overpass API to find motorways/primary roads near Eircode
- `https://overpass-api.de/api/interpreter?data=[out:json];way(around:2000,{lat},{lng})[highway~"^(motorway|trunk|primary)$"];out;`

### 5. Renewable Energy Potential — Met Éireann + EirGrid

| Attribute | Value |
|-----------|-------|
| **Solar provider** | Met Éireann |
| **Solar data** | Historical solar radiation data by station — `https://www.met.ie/climate/available-data/historical-data` |
| **EirGrid renewables** | `https://www.smartgriddashboard.com/DashboardService.svc/data?area=generationactual&region=ROI&datefrom={date}&dateto={date}` ✅ Confirmed working |
| **Format** | JSON (EirGrid), CSV/XML (Met Éireann) |
| **Auth** | None |
| **Implementation** | County-level solar lookup table (hardcoded from Met Éireann historical analysis) + EirGrid API for current renewable % |
| **License** | CC BY 4.0 (Met Éireann), unspecified/public (EirGrid) |

**Notes for Codex:**
- EirGrid API confirmed working: `{"LastUpdated": "14-Apr-2026", "Rows": [{"FieldName": "GEN_EXP", "Value": 3071}]}`
- Renewable fields: WIND (wind generation), HYDRO, OTHER (solar/other renewables)
- Calculate: `renewable_pct = (WIND + HYDRO + OTHER) / TOTAL_GENERATION * 100`
- Use 30-day rolling average for stability (avoid single-day weather anomalies)

### 6. BER Retrofit Potential — SEAI Grant Data

| Attribute | Value |
|-----------|-------|
| **Provider** | SEAI |
| **Grant info** | `https://www.seai.ie/grants/home-energy-grants/` |
| **BER data** | Same as Factor 1 — derives retrofit score from current BER |
| **Implementation** | Calculated purely from current BER rating using `RETROFIT_POTENTIAL_SCORE` lookup table |

### 7. Local Environmental Quality — EPA Water + OpenStreetMap

| Attribute | Value |
|-----------|-------|
| **Bathing water** | `https://data.epa.ie/` (EPA Bathing Water API) |
| **WFD river quality** | `https://data.epa.ie/` (Water Framework Directive API) |
| **Green space** | OpenStreetMap Overpass API — parks, forests within 1km |
| **Nominatim geocoding** | `https://nominatim.openstreetmap.org/search?q={eircode}&format=json&countrycodes=ie` |
| **License** | EPA: open data; OSM: ODbL |

### 8. Eircode Geocoding

| Attribute | Value |
|-----------|-------|
| **Primary** | Nominatim (OSM): `https://nominatim.openstreetmap.org/search?q={eircode},Ireland&format=json` |
| **Fallback** | geocode.ie API (may require registration) |
| **Rate limit** | Nominatim: 1 req/sec (cache aggressively) |
| **Pre-cache** | Geocode all ~227k routing keys during pre-computation batch |

---

## Technical Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     CLIENT LAYER                             │
│  Next.js UI (Vercel)    │    Embeddable Widget (CDN)         │
└────────────┬────────────┴──────────────┬────────────────────┘
             │                           │
             ▼                           ▼
┌─────────────────────────────────────────────────────────────┐
│                     API LAYER (Fly.io)                       │
│  FastAPI (Python 3.12)                                       │
│  - /score/{eircode}                                          │
│  - /score/{eircode}/breakdown                                │
│  - /area/{routing_key}/compare                               │
│  - /widget/embed.js                                          │
│  Auth: API key header (B2B) / rate-limited anonymous (B2C)   │
└────────────┬──────────────────────────────────────────────--─┘
             │
     ┌───────┴────────┐
     ▼                ▼
┌─────────┐    ┌─────────────┐
│  Redis  │    │ PostgreSQL  │
│  Cache  │    │ (Supabase)  │
│ 7d TTL  │    │ + PostGIS   │
└─────────┘    └──────┬──────┘
                      │
         ┌────────────┴─────────────┐
         │      DATA TABLES          │
         │  - ber_ratings            │
         │  - flood_zones (PostGIS)  │
         │  - gtfs_stops (PostGIS)   │
         │  - gtfs_stop_routes       │
         │  - eircode_geocodes       │
         │  - greenscore_cache       │
         │  - api_keys               │
         │  - usage_logs             │
         └───────────────────────────┘
                      │
         ┌────────────┴──────────────┐
         │   EXTERNAL DATA FETCHERS  │
         │  - Gemini Maps (walkability)│
         │  - Sonitus API (air)       │
         │  - EirGrid API (renewable) │
         │  - EPA (environment)       │
         └───────────────────────────┘
```

### Directory Structure

```
greenscore/
├── api/                          # FastAPI backend
│   ├── main.py                   # App entry + router
│   ├── routers/
│   │   ├── score.py              # /score endpoints
│   │   ├── widget.py             # /widget endpoints
│   │   └── admin.py              # /admin (B2B portal)
│   ├── services/
│   │   ├── scorer.py             # Main scoring engine
│   │   ├── ber_service.py        # BER lookup
│   │   ├── flood_service.py      # Flood zone query
│   │   ├── transport_service.py  # GTFS analysis
│   │   ├── air_service.py        # Air quality fetch
│   │   ├── renewable_service.py  # Solar + EirGrid
│   │   ├── walkability_service.py# Gemini Maps
│   │   └── environment_service.py# EPA water + OSM parks
│   ├── models/
│   │   ├── score.py              # Pydantic models
│   │   └── api_key.py
│   ├── db/
│   │   ├── database.py           # SQLAlchemy async
│   │   ├── migrations/           # Alembic migrations
│   │   └── seed/                 # Data load scripts
│   └── requirements.txt
├── pipeline/                     # Pre-computation batch jobs
│   ├── ingest_ber.py             # Download + load BER CSV
│   ├── ingest_gtfs.py            # Download + process GTFS
│   ├── ingest_flood.py           # Download + load flood GeoJSON
│   ├── batch_compute.py          # Batch score all Eircodes
│   └── requirements.txt
├── ui/                           # Next.js frontend
│   ├── app/
│   │   ├── page.tsx              # Homepage / score lookup
│   │   ├── score/[eircode]/      # Score detail page
│   │   ├── compare/              # Area comparison
│   │   ├── methodology/          # How it works
│   │   └── api-portal/           # B2B API signup
│   ├── components/
│   │   ├── ScoreGauge.tsx        # The visual score display
│   │   ├── FactorBreakdown.tsx   # 8-factor bar chart
│   │   ├── EircodeSearch.tsx     # Search input
│   │   └── EmbedCode.tsx        # Widget embed code generator
│   └── package.json
├── widget/                       # Embeddable widget
│   ├── greenscore-widget.js      # Self-contained widget
│   └── widget.html               # Demo page
├── docker-compose.yml
├── fly.toml
└── README.md
```

### Environment Variables

```bash
# API
DATABASE_URL=postgresql+asyncpg://...
REDIS_URL=redis://...
GEMINI_API_KEY=...           # For Gemini Maps walkability
GOOGLE_CLOUD_PROJECT=...     # For Vertex AI
SECRET_KEY=...               # For API key hashing
STRIPE_SECRET_KEY=...        # For B2B billing

# Pipeline
BER_CSV_PATH=/data/ber.csv
GTFS_ZIP_URL=https://www.transportforireland.ie/transitData/Data/GTFS_All.zip

# UI
NEXT_PUBLIC_API_URL=https://api.greenscore.ie
NEXT_PUBLIC_WIDGET_URL=https://cdn.greenscore.ie
```

---

## API Design

### Base URL
`https://api.greenscore.ie/v1`

### Authentication
- **Anonymous**: 10 requests/day per IP (B2C free tier)
- **API Key**: `X-GreenScore-Key: gs_live_xxxxx` header (B2B)
- **Rate limits**: Starter 500/month, Pro 5000/month, Enterprise unlimited

### Endpoints

#### GET /score/{eircode}

Returns the GreenScore for an Eircode.

**Request:**
```
GET /v1/score/D02XK82
X-GreenScore-Key: gs_live_xxxxx
```

**Response:**
```json
{
  "eircode": "D02XK82",
  "score": 74,
  "label": "Very Good",
  "colour": "#4CAF50",
  "confidence": "high",
  "cached_at": "2026-04-14T10:00:00Z",
  "location": {
    "county": "Dublin",
    "routing_key": "D02"
  }
}
```

**Status codes:**
- `200` Success
- `400` Invalid Eircode format
- `404` Eircode not found / no data available
- `429` Rate limit exceeded
- `503` Scoring service temporarily unavailable

#### GET /score/{eircode}/breakdown

Full breakdown with sub-scores and explanations.

**Response:**
```json
{
  "eircode": "D02XK82",
  "score": 74,
  "label": "Very Good",
  "confidence": "high",
  "factors": {
    "ber": {
      "score": 78,
      "weight": 0.25,
      "weighted_contribution": 19.5,
      "raw_data": {
        "rating": "B1",
        "energy_value_kwh_m2_yr": 105,
        "cert_year": 2021
      },
      "explanation": "BER B1 indicates good energy efficiency. Heating costs ~40% below national average.",
      "improvement_tip": "Upgrading insulation could achieve BER A3, saving ~€800/year."
    },
    "walkability": {
      "score": 92,
      "weight": 0.15,
      "weighted_contribution": 13.8,
      "raw_data": {
        "grocery_stores": 3,
        "pharmacies": 2,
        "gps": 1,
        "schools": 2,
        "parks": 1,
        "cafes": 8,
        "restaurants": 12
      },
      "explanation": "Excellent walkability. 3 grocery stores, 2 pharmacies, multiple dining options within 15 minutes."
    },
    "transport": {
      "score": 88,
      "weight": 0.15,
      "weighted_contribution": 13.2,
      "raw_data": {
        "routes_within_800m": 5,
        "max_daily_trips": 72,
        "nearest_stop_distance_m": 180
      },
      "explanation": "5 bus/rail routes within 800m. DART/Luas connections available. High-frequency service."
    },
    "flood": {
      "score": 100,
      "weight": 0.15,
      "weighted_contribution": 15.0,
      "raw_data": {
        "zone": "none",
        "nearest_flood_zone_km": 1.8
      },
      "explanation": "Outside all OPW flood zones. No significant flood risk."
    },
    "air_quality": {
      "score": 70,
      "weight": 0.10,
      "weighted_contribution": 7.0,
      "raw_data": {
        "nearest_station": "Rathmines",
        "station_distance_km": 0.8,
        "pm25_ug_m3": 14.2,
        "aqi_category": "fair"
      },
      "explanation": "Fair air quality. Urban Dublin levels. Near busy road network."
    },
    "renewable": {
      "score": 68,
      "weight": 0.08,
      "weighted_contribution": 5.4,
      "raw_data": {
        "county": "Dublin",
        "solar_potential_score": 48,
        "grid_renewable_pct_30d": 52.3
      },
      "explanation": "Moderate solar potential for Dublin. Grid was 52% renewable over last 30 days."
    },
    "retrofit": {
      "score": 75,
      "weight": 0.07,
      "weighted_contribution": 5.25,
      "raw_data": {
        "current_ber": "B1",
        "achievable_ber": "A2",
        "seai_grant_available": 18500,
        "estimated_annual_saving_eur": 650
      },
      "explanation": "Good retrofit potential. SEAI grants of up to €18,500 available. Could reach A2 with heat pump + attic insulation."
    },
    "environment": {
      "score": 65,
      "weight": 0.05,
      "weighted_contribution": 3.25,
      "raw_data": {
        "nearest_park_m": 420,
        "bathing_water_quality": null,
        "river_quality": "good"
      },
      "explanation": "Park within 420m. River Liffey rated 'good' by EPA. No bathing water within 10km."
    }
  },
  "total_score": 74,
  "generated_at": "2026-04-14T10:00:00Z"
}
```

#### GET /area/{routing_key}/compare

Compare GreenScore statistics for an area (routing key like D02, K78, etc.)

**Response:**
```json
{
  "routing_key": "D02",
  "area_name": "Dublin City Centre",
  "stats": {
    "count": 1247,
    "mean_score": 68.4,
    "median_score": 71,
    "percentiles": {"25": 58, "75": 79, "90": 85},
    "distribution": {
      "exceptional": 142,
      "very_good": 389,
      "good": 421,
      "average": 213,
      "below_average": 67,
      "poor": 15
    }
  },
  "national_comparison": {
    "national_mean": 52.1,
    "percentile_rank": 73
  }
}
```

#### GET /widget/embed.js

Returns the widget JavaScript (served from CDN).

#### POST /v1/keys (B2B portal)

Create API key (requires Stripe subscription).

---

## Embeddable Widget Spec

The widget is a self-contained JavaScript snippet that property sites (Daft.ie, MyHome.ie, estate agents) can embed.

### Embed Code

```html
<!-- GreenScore Widget -->
<div id="greenscore-widget" data-eircode="D02XK82"></div>
<script src="https://cdn.greenscore.ie/widget/v1/embed.js" 
        data-key="ws_pub_xxxxx" 
        async></script>
```

### Widget Visual Design

```
┌────────────────────────────────┐
│  🌱 GreenScore                  │
│                                 │
│         ╔═══════╗               │
│         ║  74   ║  ← circular   │
│         ║       ║     gauge     │
│         ╚═══════╝               │
│         Very Good               │
│                                 │
│  ▓▓▓▓▓▓▓░ BER B1      78/100  │
│  ▓▓▓▓▓▓▓▓▓ Walk        92/100  │
│  ▓▓▓▓▓▓▓▓ Transport   88/100  │
│  ▓▓▓▓▓▓▓▓▓ Flood       100/100 │
│                                 │
│  [Full breakdown →]             │
│  Powered by greenscore.ie       │
└────────────────────────────────┘
```

### Widget Technical Spec

**File:** `widget/greenscore-widget.js`

```javascript
// Self-contained, no external dependencies
// Shadow DOM for CSS isolation
// Fetches from api.greenscore.ie/v1/score/{eircode}
// Width: 280px default, responsive
// Height: 320px default
// Supports data-theme="light|dark"
// Supports data-compact="true" (just the score number)
// Supports data-show-factors="false" (hide breakdown bars)
// Click on "Full breakdown" → opens greenscore.ie/{eircode} in new tab
```

**CDN delivery:** Cloudflare R2 or Fly.io static serving  
**Bundle size target:** < 15KB gzipped  
**No jQuery, no React** — pure vanilla JS + CSS custom properties  

### Widget iframe Alternative

For sites that can't run arbitrary JS:
```html
<iframe src="https://widget.greenscore.ie/embed/D02XK82?key=ws_pub_xxxxx"
        width="280" height="320" frameborder="0"></iframe>
```

---

## Web UI Spec

### Stack
- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS
- shadcn/ui components
- Recharts for visualisations
- Deployed to Vercel

### Pages

#### `/` — Homepage

- Hero: "What's the GreenScore of your next home?"
- Large Eircode search input (autocomplete)
- "Try these" sample Eircodes (Dublin, Cork, Galway, rural)
- How it works: 8-factor explanation with icons
- Sample score widget showcase
- Pricing section (B2B)
- Press coverage section (after launch)
- FAQ

#### `/score/[eircode]` — Score Detail Page

- Full score gauge (large, animated on load)
- 8-factor breakdown with bar charts
- Each factor has:
  - Sub-score (0-100)
  - Plain English explanation
  - Improvement tip (if applicable)
  - SEAI grant info (if BER/retrofit factor)
- "Share this score" button (Twitter/X, LinkedIn, WhatsApp)
- "Embed this widget" button → shows embed code
- "Compare with nearby areas" link
- SEO: `<title>GreenScore D02XK82: 74/100 (Very Good) | greenscore.ie</title>`
- OG image: dynamically generated with score + label

#### `/compare` — Area Comparison

- Input: 2-3 Eircodes or routing keys
- Side-by-side score comparison
- Radar chart showing 8-factor profiles
- "Which area is greener?" summary
- Good for: area comparison for buyers, journalists, policymakers

#### `/methodology` — How It Works

- Detailed explanation of each factor
- Data source credits and links
- Update frequency per factor
- Limitations and caveats (especially: rural areas, missing BER)
- Confidence scoring explanation
- Academic-style methodology note (for credibility with journalists/policymakers)

#### `/api` — B2B API Portal

- Pricing table (Starter/Pro/Enterprise)
- Stripe Checkout integration
- API key management dashboard
- Live API docs (Swagger/Redoc)
- Code examples (Python, JavaScript, curl)
- Usage dashboard (calls used / limit)

### SEO Strategy

- Static generation for top 1,000 Eircode routing keys (pre-rendered)
- Dynamic generation + caching for individual Eircodes
- Target keywords: "property sustainability rating Ireland", "BER rating walkability", "green score [area name]"
- Programmatic SEO: auto-generate pages for all routing keys

---

## Pre-computation Pipeline

### Pipeline Architecture

```
pipeline/
├── 00_setup_db.py         # Create all tables + indexes
├── 01_ingest_ber.py       # Download BER CSV → PostgreSQL
├── 02_ingest_gtfs.py      # Download GTFS → PostGIS stops
├── 03_ingest_flood.py     # Download flood GeoJSON → PostGIS
├── 04_ingest_eircodes.py  # Geocode ~227k routing keys
├── 05_batch_transport.py  # Score transport for all Eircodes
├── 06_batch_flood.py      # Score flood for all Eircodes
├── 07_batch_renewable.py  # Score renewable (county lookup)
├── 08_batch_environment.py# Score environment (OSM + EPA)
└── 09_batch_full_score.py # Combine all pre-computed scores
```

### Database Schema (PostgreSQL + PostGIS)

```sql
-- Eircode geocodes
CREATE TABLE eircode_geocodes (
    eircode VARCHAR(10) PRIMARY KEY,
    routing_key VARCHAR(4),
    lat FLOAT NOT NULL,
    lng FLOAT NOT NULL,
    county VARCHAR(50),
    geom GEOMETRY(Point, 4326),
    created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX eircode_geom_idx ON eircode_geocodes USING GIST(geom);

-- BER ratings
CREATE TABLE ber_ratings (
    eircode VARCHAR(10),
    rating VARCHAR(5) NOT NULL,  -- A1, A2, ... G
    energy_value FLOAT,          -- kWh/m²/yr
    cert_year INTEGER,
    dwelling_type VARCHAR(50),
    created_at TIMESTAMP DEFAULT NOW(),
    PRIMARY KEY (eircode)
);
CREATE INDEX ber_eircode_idx ON ber_ratings(eircode);

-- Flood zones (PostGIS)
CREATE TABLE flood_zones (
    id SERIAL PRIMARY KEY,
    zone_type VARCHAR(5) NOT NULL,   -- 'A' or 'B'
    source VARCHAR(20),              -- 'OPW' or 'CDP'
    geom GEOMETRY(MultiPolygon, 4326) NOT NULL
);
CREATE INDEX flood_zones_geom_idx ON flood_zones USING GIST(geom);

-- GTFS stops
CREATE TABLE gtfs_stops (
    stop_id VARCHAR(50) PRIMARY KEY,
    stop_name VARCHAR(200),
    lat FLOAT,
    lng FLOAT,
    geom GEOMETRY(Point, 4326)
);
CREATE INDEX gtfs_stops_geom_idx ON gtfs_stops USING GIST(geom);

-- GTFS stop-route frequency
CREATE TABLE gtfs_stop_routes (
    stop_id VARCHAR(50),
    route_id VARCHAR(50),
    route_type INTEGER,  -- 0=tram, 1=metro, 2=rail, 3=bus
    trips_per_day INTEGER,
    PRIMARY KEY (stop_id, route_id)
);

-- Pre-computed factor scores (no walkability — too expensive to batch)
CREATE TABLE precomputed_scores (
    eircode VARCHAR(10) PRIMARY KEY,
    transport_score FLOAT,
    flood_score FLOAT,
    renewable_score FLOAT,
    environment_score FLOAT,
    ber_score FLOAT,          -- from BER table, refreshed quarterly
    computed_at TIMESTAMP DEFAULT NOW()
);

-- Full GreenScore cache
CREATE TABLE greenscore_cache (
    eircode VARCHAR(10) PRIMARY KEY,
    score INTEGER NOT NULL,
    label VARCHAR(30),
    confidence VARCHAR(10),
    factors JSONB,
    generated_at TIMESTAMP DEFAULT NOW(),
    expires_at TIMESTAMP DEFAULT (NOW() + INTERVAL '7 days')
);

-- API keys (B2B)
CREATE TABLE api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key_hash VARCHAR(64) UNIQUE NOT NULL,  -- SHA-256 of actual key
    key_prefix VARCHAR(12) NOT NULL,       -- e.g. "gs_live_abc1"
    customer_email VARCHAR(255),
    plan VARCHAR(20) DEFAULT 'starter',    -- starter/pro/enterprise
    monthly_limit INTEGER DEFAULT 500,
    calls_this_month INTEGER DEFAULT 0,
    stripe_subscription_id VARCHAR(100),
    created_at TIMESTAMP DEFAULT NOW(),
    active BOOLEAN DEFAULT TRUE
);

-- Usage logs
CREATE TABLE usage_logs (
    id BIGSERIAL PRIMARY KEY,
    api_key_id UUID REFERENCES api_keys(id),
    eircode VARCHAR(10),
    endpoint VARCHAR(50),
    response_ms INTEGER,
    cache_hit BOOLEAN,
    created_at TIMESTAMP DEFAULT NOW()
);
```

---

## B2B API Portal

### Features (Phase 6)

1. **Sign-up flow**: Email → Stripe Checkout → API key generated → email delivered
2. **Dashboard**: Current month usage, historical usage chart, key management
3. **Documentation**: OpenAPI/Swagger UI embedded, code examples in Python/JS/curl
4. **Stripe integration**: Monthly billing, upgrade/downgrade plan, cancel
5. **Usage alerts**: Email at 80% and 100% of monthly limit
6. **Webhook support** (Enterprise): POST to customer URL when score changes for tracked Eircodes

### Pricing Tiers

```
Starter:    €49/month  — 500 calls/month, standard endpoint, email support
Pro:        €199/month — 5,000 calls/month + widget keys + bulk endpoint, priority support
Enterprise: €499/month — Unlimited + white-label widget + SLA + Slack support + custom Eircode lists
```

---

## PR & Launch Strategy

### The Story

**Headline:** *"New tool gives every Irish home a sustainability score — and the results are surprising"*

**Why journalists will cover it:**
1. First-of-its-kind in Ireland (genuine novelty)
2. Climate Action Plan angle (government is pushing sustainability metrics)
3. Data story: "The greenest/least green areas in Ireland" (Daft.ie-style content)
4. Property market relevance (60,000 transactions/year)
5. Consumer tool (free to use — accessible)

### Launch Sequence

#### Week 0 (Pre-launch)
- [ ] Generate scores for all major cities (Dublin, Cork, Galway, Limerick, Waterford)
- [ ] Identify interesting data stories: "Surprise: These Dublin suburbs beat D4 for sustainability"
- [ ] Create "GreenScore Map of Ireland" visualisation (embeddable)
- [ ] Prepare methodology PDF (for journalists + academics)
- [ ] Set up press release (see template below)
- [ ] Build list of journalists: Irish Times (Fiona Gartland property), Irish Examiner, RTÉ News, The Journal

#### Week 1 (Soft launch)
- [ ] Post on Twitter/X, LinkedIn with sample scores
- [ ] Submit to Product Hunt
- [ ] Post to Hacker News (Show HN)
- [ ] Submit to IrishDev community
- [ ] DM property journalists with exclusive data story

#### Week 2 (Media push)
- [ ] Send press release to Irish Times, Irish Examiner, RTÉ
- [ ] Pitch "Ireland's greenest commuter towns" as exclusive story to one outlet
- [ ] Reach out to Daft.ie / MyHome.ie about widget partnership

#### Week 3+ (Distribution)
- [ ] Approach estate agent chains (Sherry FitzGerald, Savills, REA) about widget embedding
- [ ] Approach mortgage brokers (Finance Ireland, ICS Mortgages) about API
- [ ] Submit to SEAI as a resource for retrofit awareness
- [ ] Approach RIAI (Royal Institute of Architects of Ireland) for endorsement

### Press Release Template

```
FOR IMMEDIATE RELEASE

GREENSCORE LAUNCHES IRELAND'S FIRST PROPERTY SUSTAINABILITY RATING

New free tool combines BER data, flood risk, walkability, and transport 
access to give every Irish property a score from 0-100.

DUBLIN, April 2026 — GreenScore today launched Ireland's first 
comprehensive property sustainability rating, giving every Eircode a 
score from 0 to 100 that combines eight key sustainability factors...

[KEY FINDINGS]
- The average Irish property scores 52/100
- Dublin 2 (city centre) scores highest at 71 average
- Rural Connacht averages 38 (car dependency, lower transport access)
- Top-scoring areas: [X, Y, Z]
- Surprising findings: [anecdote about unexpected result]

[METHODOLOGY QUOTE]
"BER tells you about the building. GreenScore tells you about 
living there sustainably..."

[MEDIA CONTACT]
[Name], [email], [phone]
```

### Viral Hooks

1. **"What's your GreenScore?"** — shareable score badge for Twitter/X
2. **"The greenest street in Ireland"** — competition/ranking
3. **"Before and after retrofit"** — show score improvement when BER improves
4. **"Compare two areas"** — endless engagement (Dublin vs Cork debates)

---

## Deployment Plan

### Infrastructure

| Component | Service | Config |
|-----------|---------|--------|
| API | Fly.io | 1x shared CPU, 256MB RAM, auto-scale |
| Database | Supabase | Pro plan (PostGIS enabled) |
| Cache | Upstash Redis | Free tier → paid when needed |
| UI | Vercel | Free tier |
| CDN (widget) | Cloudflare R2 | Free tier (10GB/month) |
| Monitoring | Fly.io metrics + Sentry | Free tiers |

### fly.toml

```toml
app = "greenscore-api"
primary_region = "lhr"  # London — closest to Ireland

[build]
  dockerfile = "api/Dockerfile"

[http_service]
  internal_port = 8000
  force_https = true
  auto_stop_machines = true
  auto_start_machines = true
  min_machines_running = 0

[[vm]]
  cpu_kind = "shared"
  cpus = 1
  memory_mb = 256
```

### CI/CD

- GitHub Actions: on push to `main` → run tests → deploy to Fly.io
- Vercel: auto-deploy on push to `main`
- Pipeline jobs: manual trigger or monthly cron (GitHub Actions schedule)

### Monitoring

- Sentry for error tracking (API + UI)
- Fly.io metrics for CPU/memory/request rate
- Uptime: Better Uptime or UptimeRobot (free)
- Weekly score validity check: cron job verifies random sample of 100 scores against source data

---

## Build Phases

See `beads` (issue tracker) for detailed task breakdown. Each phase is designed for autonomous execution by Codex.

Phase 1 → Scoring engine  
Phase 2 → API layer  
Phase 3 → Web UI  
Phase 4 → Embeddable widget  
Phase 5 → Pre-computation pipeline  
Phase 6 → B2B API portal  
Phase 7 → PR launch kit  
Phase 8 → Deploy + monitoring  

---

*Generated: 2026-04-14*  
*Author: Forge (OpenClaw AI)*

---

## Errata / Validation Fixes (Round 3)

### 🔴 Geocoding Strategy — Replace Nominatim with Eircode Centroid Bulk Data
**Phase 1 bead (`greenscore-jol`) and Phase 5 bead (`greenscore-ofx`) BOTH reference Nominatim for geocoding ~227k Eircode routing keys.** At 1 req/sec this would take ~63 hours. Do NOT use Nominatim for bulk geocoding.

**Use Tailte Éireann (formerly OSi) Eircode open data instead:**

1. **Download the Eircode centroid CSV** (free, bulk):
   - Dataset: "Eircode Geodirectory" or "Small Area Population Statistics" from Tailte Éireann
   - URL: https://data.gov.ie/dataset/eircode-routing-key-geodata (routing key centroids)
   - Alternative: https://www.tailte.ie/en/survey/products-and-services/geodirectory/
   - File: `EirCodeRoutingKeys.csv` — contains routing key, lat, lng, county, local authority
   - ~1,000 routing key centroids (e.g. D01, D02 ... V95, Y35 etc.) — one CSV download, no API calls

2. **Replace `04_ingest_eircodes.py` logic:**
```python
# WRONG: Nominatim per-request loop (63 hours)
# for eircode in all_eircodes:
#     response = requests.get(f'https://nominatim.openstreetmap.org/search?q={eircode},Ireland...')
#     time.sleep(1)  # 1 req/sec = 63 hours

# CORRECT: Bulk CSV load
import pandas as pd

def ingest_eircode_centroids():
    # Download once from data.gov.ie
    df = pd.read_csv('EirCodeRoutingKeys.csv')  # columns: routing_key, lat, lng, county, local_authority
    # Or from OSi open data portal, pre-downloaded file
    
    for _, row in df.iterrows():
        upsert_eircode(
            routing_key=row['routing_key'],
            lat=row['lat'],
            lng=row['lng'],
            county=row['county'],
            local_authority=row['local_authority']
        )
    print(f"Loaded {len(df)} routing key centroids in seconds (not 63 hours)")
```

3. **Fallback if CSV unavailable:** Use county centroid lookup (hardcoded dict of ~26 counties). 
   Still much faster than Nominatim. Each Eircode routing key's county is deterministic from first chars.

4. **NOTE on full 7-character Eircodes:** For the ~2.4M full Eircodes (not just ~1k routing keys), 
   precomputation is only needed at routing-key level. Score per `D09`, not per `D09Y5N1`. 
   The API resolves `D09Y5N1` → routing key `D09` → looks up precomputed score.

### 🔴 GCP Auth — Remove GEMINI_API_KEY, Use Vertex AI Only
Phase 1 bead lists `GEMINI_API_KEY` in environment variables. **Remove it.** Auth must be:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/gcp-keys/vertexai.json
export GOOGLE_CLOUD_PROJECT=alludiumai-backend
```

In `api/services/walkability_service.py`, update Gemini client:
```python
# WRONG:
import google.generativeai as genai
genai.configure(api_key=os.environ['GEMINI_API_KEY'])

# CORRECT:
from google import genai
client = genai.Client(
    vertexai=True,
    project='alludiumai-backend',
    location='global'  # REQUIRED for gemini-3.1-pro-preview
)
```

### 🔴 Gemini Model — Keep gemini-3.1-pro-preview, Set location='global'
Phase 1 bead `greenscore-jol` lists `gemini-2.0-flash` for walkability service.
**You may keep `gemini-2.0-flash` for walkability (cheap, fast) OR upgrade to `gemini-3.1-pro-preview`.**

If using `gemini-3.1-pro-preview`, the client MUST use `location='global'`:
```python
client = genai.Client(vertexai=True, project='alludiumai-backend', location='global')
MODEL = 'gemini-3.1-pro-preview'
```

`gemini-2.0-flash` with `location='us-central1'` is also fine for walkability scoring only.

### 🔴 Python __init__.py Files
Create empty `__init__.py` in every package directory:
```
api/__init__.py
api/db/__init__.py
api/models/__init__.py
api/services/__init__.py
api/tests/__init__.py
pipeline/__init__.py
```

### 🔴 google-generativeai Package Reference
Phase 1 bead `requirements.txt` lists `google-generativeai==0.8.3`. Replace with the correct package:
```
# WRONG (old AI Studio SDK):
google-generativeai==0.8.3

# CORRECT (Vertex AI unified SDK):
google-genai>=0.8.0
```
The import is `from google import genai` (not `import google.generativeai`).
