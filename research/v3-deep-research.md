# GreenScore v3 — Deep Research Findings
*Research date: 2026-04-15 | Methodology: Live API testing + competitive analysis*

---

## Executive Summary

v2 scored 4/10 for good reason. The core architecture is sound but has two fundamental problems:

1. **Eircode geocoding fails on 7 out of 8 real Irish Eircodes tested** — this is not fixable with Nominatim alone
2. **Gemini grounded calls average 15–30 seconds each** — the current approach of 2-3 grounded calls per score means 30-60s total latency in real-world use

The product promise ("score any Irish address") is broken at the front door. Fix geocoding first, fix latency second. Everything else is refinement.

**Verdict: Worth continuing.** The data sources are real, the factor model is defensible, and the differentiator (Ireland-specific, free, instant) is achievable — but only with the right architecture changes.

---

## Task 1: Eircode Geocoding — Brutal Truth

### Live Test Results (Nominatim, 2026-04-15)

| Eircode | Label | Result |
|---------|-------|--------|
| A94 VP03 | Blackrock, Dublin | ✅ `53.3019, -6.1787` — correct postcode match |
| D02 XK82 | Dublin 2 | ❌ NO RESULT |
| P51 Y070 | Cork City | ❌ NO RESULT |
| T12 AB34 | Cork South | ⚠️ Returns a bar on Cotters Street (wrong) |
| H91 E1XY | Galway | ❌ NO RESULT |
| V94 E8PF | Limerick | ❌ NO RESULT |
| F94 YK23 | Mayo rural | ⚠️ Returns a campsite in Donegal (WRONG county) |
| Y35 F2N0 | Wexford | ❌ NO RESULT |

**Nominatim Eircode success rate: 1/8 correct (12.5%)**

This is catastrophic for a product built around Irish addresses. Nominatim knows about routing key areas (A94 = Blackrock) but NOT individual Eircodes. It will occasionally hit a match if the 7-char code happens to appear in OSM data, but this is accidental, not systematic.

Also tested: **Photon (Komoot)** — 0/6 Eircodes resolved. **GeoNames** — rate limited on demo account but known to have same OSM-based limitation.

### Alternative Geocoding Providers

#### Option 1: Google Geocoding API
- **Eircode support**: YES — Google Maps handles Irish Eircodes well (from community testing and Stack Overflow evidence)
- **Cost**: $5 per 1,000 requests (with $200/month free credit = 40,000 free requests/month)
- **Verdict**: The obvious answer. Free for most hobby/demo traffic. $5/1k is cheap for production.
- **Integration**: Simple REST — `https://maps.googleapis.com/maps/api/geocode/json?address=D02XK82&region=ie&key=KEY`
- **Note**: Donal's GCP project already exists (alludiumai-backend) — can enable Geocoding API there

#### Option 2: OSi / Tailte Éireann Eircode Locator API
- **URL**: `https://osi.ie/services/public-sector-eircode-api-locator-service/`
- **Access**: Public sector only — requires quarterly data sharing agreement
- **Verdict**: ❌ Not available for commercial/demo use without agreement

#### Option 3: GeoDirectory (An Post + Tailte Éireann)
- **What it is**: Ireland's authoritative address database — every building, every Eircode, with coordinates
- **Access**: Licensed product — not free, pricing on request
- **Verdict**: ❌ Pay-to-access. Suitable for enterprise product, not a free tool.

#### Option 4: Routing Key Centroid Fallback (Build It Yourself)
- Ireland has **139 routing keys** (first 3 chars of any Eircode)
- OSi publishes routing key boundary polygons as open data
- Can pre-compute centroid of each routing key polygon
- Gives you coordinates accurate to ~3-8km for ANY Irish Eircode — guaranteed
- **Verdict**: ✅ Best free fallback. Accuracy is "area-level" not "property-level" but sufficient for environmental scoring

#### Option 5: Nominatim with Address Fallback
When an Eircode fails, extract the routing key and query by area name:
- A94 → "Blackrock, Dublin" → works
- D02 → "Dublin 2, Ireland" → works: `53.3389, -6.2527`
- H91 → "Galway City, Ireland" → works: `53.2744, -9.0491`
- V94 → "Limerick City, Ireland" → works: `52.6486, -8.4523`
- This handles city routing keys but fails for rural ones (F94, Y35, etc.)

### Recommended Geocoding Architecture for v3

```
Eircode input → normalize (remove space, uppercase)
  → Try Nominatim with full Eircode (1 req)
  → If empty: Extract routing key → try Nominatim with "AREA NAME, Ireland"
  → If still empty: Routing key centroid lookup (from static JSON file)
  → If no routing key match: Fail with clear error

Address input (plain text):
  → Nominatim with countrycodes=ie
  → If empty: Try with ", Ireland" appended
  → If empty: Fail

Optional paid tier: Google Geocoding API as primary (replaces all above)
```

**Static routing key centroid file**: Build once from OSi open data, ship as JSON in the app. 139 records. Instant fallback, zero API calls.

### Eircode Geocoding Latency
- Nominatim: **min=112ms, avg=163ms, max=249ms** (tested 3 calls)
- Fast enough, not a bottleneck

---

## Task 2: Real Latency Benchmarking

### All API Latency Results (3 runs each, live testing)

| API | Min | Avg | Max | Notes |
|-----|-----|-----|-----|-------|
| Nominatim geocoding | 112ms | 163ms | 249ms | Excellent |
| OPW CFRAM WFS | 136ms | 817ms | 2146ms | Usually fast, occasional spike |
| EPA WFS (74 stations) | 365ms | 383ms | 417ms | Consistent, full dataset |
| Gemini Maps (walkability) | 19,680ms | 30,491ms | 42,692ms | **BRUTAL** |
| Gemini Maps (transport) | 7,723ms | 14,875ms | 25,072ms | Highly variable |
| Gemini Search (BER/energy) | 10,174ms | 14,062ms | 19,111ms | Highly variable |

### The Latency Problem — Stark Numbers

Current v2 flow for a full score:
1. Geocoding: ~200ms
2. Walkability (Gemini Maps): ~30s
3. Transport (Gemini Maps): ~15s
4. BER/Energy (Gemini Search): ~14s
5. Flood risk (OPW WFS): ~1s
6. Air quality (EPA WFS): ~400ms

**Total sequential: ~60 seconds**
**Total parallel: ~35 seconds** (dominated by walkability)

This is not a UX issue. This is a product-breaking issue. No one waits 35 seconds for a score.

### What Actually Takes This Long?

Gemini Maps grounding is slow because it's doing real Maps API lookups under the hood. The model needs to:
1. Identify the location from the prompt
2. Call Google Maps API(s) internally
3. Process results
4. Generate structured response

There's no shortcut to make a grounded Gemini call fast. It's inherently 10-40 seconds.

### Latency Solutions for v3

**Option A: Pre-compute scores per routing key (139 keys)**
- Run all computations for all 139 routing keys once, store results
- Score delivery: ~5ms (database lookup)
- Freshness: re-run weekly/monthly
- Limitation: loses address-level precision (all D02 addresses get same score)
- **Verdict**: Feasible. Good for MVP. Major limitation for differentiation.

**Option B: Two-tier scoring**
- Tier 1 (Fast, ~2s): Pre-computed routing key score + flood + air quality (real-time)
- Tier 2 (Full, ~35s): Add live Gemini walkability + transport + request-level BER
- Show tier 1 immediately, offer "detailed analysis" that loads tier 2
- **Verdict**: Best UX approach for v3

**Option C: Replace Gemini with OSM/Overpass for walkability**
- Overpass API can query OSM for amenities within X metres of any coordinate
- Returns actual place names, counts, distances
- Typically responds in 1-3 seconds
- No AI hallucination — pure data
- Transport: Use Transitland or GTFS Ireland data (NTA publishes GTFS feeds)
- **Verdict**: ✅ Best technical solution. More accurate, much faster, no cost.

**Option D: Cache Gemini responses**
- Gemini walkability for "Blackrock, Dublin" is the same every day
- Cache per routing key: 139 entries, refresh weekly
- First call is slow, all subsequent calls instant
- **Verdict**: Good interim solution, but Overpass is better long-term

---

## Task 3: Factor Quality — Honest Assessment

### Factor 1: Flood Risk (OPW CFRAM)
**Rating: 7/10 — Good data, coverage gaps**

Real API results:
- Dublin wide area (310k-325k, 228k-244k): **268 features** — rich data
- Blackrock tight box: **75 features** — address-level precision
- Cork city: **0 features** — CFRAM doesn't cover Cork city in these layers
- Ballina, Mayo: **0 features** — rural Ireland largely unmapped

Assessment: Works beautifully where CFRAM has data. Fails silently for ~60% of Ireland where CFRAM has no coverage. Zero features means "not modelled" not "not flooded." The scoring logic must communicate this honestly.

Does it differentiate? **Yes**, for cities/towns in the CFRAM study. **No** for rural areas where everything scores the same (no data = no flood risk assigned).

Would a human agree? **Mostly yes.** The areas that score as flood-risk positive (Limerick city quays, Clonmel, etc.) are genuinely flood-prone. Areas with no features (rural Monaghan) are correctly identified as low-risk.

**Fix needed**: When CFRAM returns 0 features, don't call it "no flood risk." Call it "not in a CFRAM modelled area." Also check national flood maps (https://www.floodinfo.ie/map/) as supplement.

### Factor 2: Air Quality (EPA WFS)
**Rating: 6/10 — Right approach, proxy is crude**

Real API results: EPA stations load reliably (365-417ms, 74 stations nationwide)

Distance to nearest station:
- Dublin City Centre: **1.0km** to Winetavern Street (Urban/Background)
- Cork City: **0.6km** to Cork UCC (Urban/Background)
- Ballina, Mayo: **21.5km** to Castlebar (Suburban/Background)

Assessment: The station coverage is reasonable for cities (1-5km to nearest station), poor for rural areas (10-30km to nearest station). The distance proxy is crude but directionally correct.

Does it differentiate? **Yes**, between urban and rural. **Poorly** between different urban areas (all city-centre stations are "Urban/Background").

Would a human agree? **Partially.** Dublin city = lower air quality than rural Kerry. This is true. But calling Phoenix Park and Ringsend the same is wrong — Ringsend is genuinely worse (near port/industry).

**Missing**: No actual PM2.5/PM10 readings — just station proximity and classification. The airquality.ie API returns PNG images, not data. To get real readings you'd need to scrape `https://airquality.ie/station/EPA-X` pages or find an undocumented JSON endpoint.

### Factor 3: Walkability (Gemini Maps)
**Rating: 3/10 — Unreliable, hallucination-prone, too slow**

Raw observations:
- Gemini's own walkability_score: **Dingle 92**, Blackrock 54, Maynooth 27 — meaningless
- Category counts are more reliable but incomplete (Maynooth pharmacies empty despite them existing)
- Response format inconsistent — sometimes JSON, sometimes prose (Galway returned prose)
- Latency: 20-43 seconds per call

Assessment: The data is directionally useful but unreliable as a source of truth. A score built on "count of categories Gemini thinks it found" is fragile.

**Better alternative: Overpass API (OSM)**
```
[out:json][timeout:10];
(
  node["amenity"~"supermarket|pharmacy|school|restaurant|cafe|gym"](around:1000,53.30,-6.18);
  way["amenity"~"supermarket|pharmacy|school|restaurant|cafe|gym"](around:1000,53.30,-6.18);
);
out count;
```
- Returns actual POI counts from OSM database
- Response time: 1-3 seconds
- Deterministic: same query = same result
- Coverage: Good for Irish cities, reasonable for towns, sparse for rural

### Factor 4: Public Transport (Gemini Maps)
**Rating: 4/10 — DART detection works, buses are fiction**

Key findings:
- DART station detection: **Reliable** — Blackrock returned correct DART stations
- Bus route numbers: **Unreliable** — returns "Multiple routes available" instead of 46A, 7, 7B
- Prose responses: Galway returned paragraph text not JSON
- Latency: 8-25 seconds

**Better alternative: NTA GTFS data**
- Transport for Ireland (NTA) publishes GTFS feeds — complete route/stop data
- Pre-process: find all stop locations → create stop-to-coordinates lookup
- Query: "stops within X metres of coordinate" — instant from pre-loaded data
- Coverage: All bus, rail, DART, Luas, rural bus
- Free, authoritative, deterministic

### Factor 5: BER/Energy Efficiency
**Rating: 2/10 — National stat dressed up as local signal**

Reality: There is no per-address BER API. SEAI's BER register has no public JSON endpoint.

What v2 actually uses: Gemini Search returning national/county-level averages inferred from CSO reports. This means:
- Dublin 2 gets the same "national C2 average" as everywhere else
- The factor provides almost zero differentiation between addresses

Would a human agree with the score? **No.** A 1980s Ringsend terrace and a 2022 Sandyford apartment would get identical energy scores. That's broken.

**Potential fixes:**
1. **Proxy from build era**: OSi can tell you when an area was largely built (pre/post 1980). Newer = better BER.
2. **Property type proxy**: Apartment in modern complex → better BER than detached period house
3. **Routing key BER statistics**: SEAI does publish county-level BER statistics — pre-process these by routing key area
4. **Drop the factor entirely**: Better to have 4 accurate factors than 5 factors where one is fake
5. **CSO SAPS data**: 2022 Census Small Area Population Statistics include housing type and age — usable as BER proxy

---

## Task 4: What Would Make This 11/10?

### What Walk Score Does That We Don't
- Uses actual road network distance, not straight-line radius
- Weighted by amenity type: grocery store = highest weight, gym = lower weight
- Distance decay function: full points if within 5-min walk, zero after 30-min walk
- 100-point scale with defined categories (0-24 car-dependent, 90-100 walker's paradise)
- **Our weakness**: We use Gemini's arbitrary 0-10 score or raw category count. Walk Score's methodology is transparent and comparable.

### What EPC Ratings (UK) Do That We Don't
- Per-property energy data from physical assessments
- Properties are scored A-G
- We have no equivalent — SEAI BER is A-G but no public API
- UK EPCs are downloadable as open data (entire national register)
- Ireland hasn't done this. Missing.

### Game-Changing Irish Data Sources We're NOT Using

**1. Pobal HP Deprivation Index** ⭐⭐⭐
- Scores every Small Area in Ireland on a deprivation scale (-40 to +40)
- Covers: unemployment, education attainment, housing quality, age profile
- Available as downloadable CSV + can be joined to address via CSO Small Areas
- What it would add: "Neighbourhood quality" signal that actually reflects lived reality
- Access: Free download from data.gov.ie

**2. CSO Small Area Population Statistics (SAPS 2022)** ⭐⭐⭐
- Every Small Area in Ireland (~19,000 areas of ~100 households each)
- Includes: Housing age, housing type (apartment/house), occupancy, car ownership
- Housing age → BER proxy
- Car ownership → inverse transport score signal
- Access: Free CSV download, spatial join needed

**3. Irish Property Price Register (PSRA)** ⭐⭐
- Every property sale in Ireland since 2010 with address and price
- No direct API but downloadable CSVs by year
- What it would add: "Median sale price in last 3 years" for the area
- People love price data — immediate shareability
- Note: Dublin-only version available via data.gov.ie API

**4. NTA GTFS Feed** ⭐⭐⭐
- Complete public transport schedule + stop location data for all of Ireland
- Free download from transportforireland.ie
- Pre-process to create "stops near coordinate" lookup
- Replaces unreliable Gemini transport factor entirely
- Would make transport scoring **authoritative** instead of speculative

**5. OSM Overpass API** ⭐⭐⭐
- Replace Gemini Maps walkability with direct OSM queries
- Faster (1-3s), cheaper (free), more consistent, deterministic
- Missing some new businesses but comprehensively covers established amenities
- Would make walkability **much more reliable**

**6. National Broadband Map (ComReg/DCCAE)** ⭐
- Broadband coverage by Eircode routing key
- Available at nbi.ie/coverage-map — scrape-able
- Relevant for WFH scoring ("is this area fibre/NGA capable?")

**7. Open Street Map School Catchments (Inferred)** ⭐
- Not official but OSM has most Irish primary/secondary schools
- Parents care deeply about school proximity — strong engagement signal

### What Would Make Someone Screenshot and Share This?

Currently: A number between 0-100. **Nobody shares a number.**

What creates shareability:
1. **Comparison**: "Your house scores better than 73% of Irish homes"
2. **Surprising insight**: "High flood risk — 3 flood zones within 200m"
3. **Visualisation**: A map with the score overlaid
4. **Narrative**: "Walkability: 8/10 — 27 cafes and restaurants within 1km, DART station 3 min walk"
5. **What's missing**: "No supermarket within 1km — nearest is Tesco on Main Street, 1.4km"
6. **Price signal**: "Median sale price in this area: €485,000 (last 2 years)"

The current output is a bar chart of 5 scores. That's analytical, not emotional. People share things that confirm identity or spark conversation.

**The 11/10 version tells a story, not a score.**

---

## Task 5: Alternative Architecture Assessment

### Option A: Real-Time Scoring (Current v2 Approach)
- Geocode → call all APIs → return score
- Latency: 35-60 seconds for full score
- **Verdict**: Unacceptable for production. Fine for demo with loading states.

### Option B: Pre-Computed Per Routing Key (139 keys)
- Pre-run all computations for all 139 routing keys
- Store in JSON file or simple SQLite
- API response: ~5ms
- Score update: Weekly cron job

**Feasibility analysis:**
- 139 routing keys × Nominatim geocoding = 139 calls (trivial)
- 139 keys × OPW CFRAM queries = 139 calls at ~1s each = 2 minutes
- 139 keys × EPA nearest station = instant (74 stations already loaded)
- 139 keys × Gemini Maps walkability = 139 × ~30s = **70 minutes** at current serial speed
  - With parallelism (10 concurrent): 7 minutes
  - But Gemini rate limits will kick in
- 139 keys × Gemini transport = another 70 minutes
- **Total for Gemini-based pre-computation: ~2-3 hours** — feasible as weekly job

Using OSM Overpass instead:
- 139 keys × Overpass = 139 × 2s = ~5 minutes
- **Total pre-computation with Overpass: ~15 minutes** — very feasible

**Key limitation**: Routing key scores mean A94 VP03 (Blackrock mansion) and A94 XY01 (Blackrock apartment) get identical scores. The score becomes "area score" not "property score." For environmental factors (flood, air quality, walkability, transport), this is largely acceptable — these factors don't vary much within a routing key area. BER and property-specific data cannot be generalised this way.

### Option C: Hybrid Approach (Recommended)

```
User submits Eircode/address
  → Geocode: 200ms
  → Parallel fast tier (from cache/pre-computed):
      - Routing key score (pre-computed): <5ms
      - EPA air quality: 400ms
      - OPW flood: 500ms
  → Display score at ~1 second
  → Optional: "Detailed analysis" button triggers:
      - Live Gemini walkability + transport (30s)
      - Shows progress as each factor completes
```

**Score refresh strategy:**
- Flood + Air Quality: daily refresh (data changes slowly)
- Walkability + Transport: weekly refresh (businesses/routes don't change fast)
- BER: monthly (or use CSO SAPS proxy — static)

### Option D: Report Mode vs Score Mode

**Score mode** (current): Single number, instant gratification, shareable
**Report mode** (alternative): Full narrative, 3-5 paragraphs, takes 45 seconds

Which is more valuable?
- For consumers: Score (shareable, quick decision)
- For agents/developers: Report (authoritative, detailed)
- For GreenScore as a product: **Both** — score is the hook, report is the upsell

**Recommendation**: Default to score with routing-key-level speed. Optional "full report" that uses live Gemini calls and takes 30-45s. Show progress by factor.

### Caching Strategy

```
Layer 1: In-memory LRU cache (Node.js process)
  - Key: routing key (3 chars)
  - TTL: 24 hours
  - Size: 139 entries × ~2KB = ~280KB — tiny

Layer 2: Pre-computed JSON file
  - Generated weekly by cron
  - Loaded at startup
  - Covers all 139 routing keys
  - Zero latency for any cached query

Layer 3: Per-address cache (only for premium/paid tier)
  - Key: full Eircode
  - TTL: 7 days
  - Only created when user requests a specific address
```

---

## Key Decisions for v3 Planning

### Non-negotiable changes
1. **Replace Nominatim-only geocoding** with: Nominatim + routing key centroid fallback JSON file. Optionally: Google Geocoding API as primary.
2. **Pre-compute routing key scores** and serve from cache. Raw real-time Gemini on every request is not viable.
3. **Replace Gemini transport factor** with NTA GTFS data — authoritative, deterministic, fast.
4. **Replace Gemini walkability** with OSM Overpass API — same reason.
5. **Drop or reframe BER factor** — current implementation returns national average regardless of address. Either replace with SAPS housing age proxy or remove it.

### High-value additions
6. **Add Pobal HP Deprivation Index** — best freely available signal for "neighbourhood quality"
7. **Add area median price** from Property Price Register CSV — immediate shareability
8. **Add narrative output** — stop returning just numbers, tell a story

### Architecture change
9. **Two-tier response**: Pre-computed score in <2s, full report on demand in ~35s

### What to NOT do in v3
- Do NOT keep Gemini transport/walkability as real-time calls in the critical path
- Do NOT present BER factor as meaningful without a reliable data source
- Do NOT use a single geocoder — Eircodes fail too often on Nominatim

---

## Appendix: Data Source Summary

| Source | What it provides | Latency | Cost | Reliability |
|--------|-----------------|---------|------|-------------|
| Nominatim | Geocoding (towns/addresses) | 112-249ms | Free | ✅ Good for addresses, poor for Eircodes |
| Google Geocoding API | Geocoding incl. Eircodes | ~200ms | $5/1k | ✅ Excellent |
| OSi Routing Key boundaries | Eircode area centroids | Static | Free | ✅ 100% coverage |
| OPW CFRAM WFS | Flood zone polygons | 136ms-2s | Free | ✅ Where data exists |
| EPA WFS | Air quality stations | 365-417ms | Free | ✅ 74 stations |
| NTA GTFS | Transport stops/routes | Static | Free | ✅ Authoritative |
| OSM Overpass | Amenity counts | 1-3s | Free | ✅ Good for cities |
| Gemini Maps | Walkability/transport | 8-43s | GCP cost | ⚠️ Inconsistent |
| Gemini Search | BER/energy proxy | 10-19s | GCP cost | ⚠️ National average only |
| Pobal HP Deprivation | Area deprivation index | Static | Free | ✅ Every Small Area |
| CSO SAPS 2022 | Housing age/type | Static | Free | ✅ Authoritative |
| PSRA PPR | Sale prices | CSV download | Free | ✅ Every sale since 2010 |

---

## Conclusion

**Is GreenScore worth continuing?** Yes.

The core concept is real: Ireland has no good, free, instant property environment scorer. The data to build one exists. The technical problems are solvable.

**What needs to change:**
- Geocoding is broken. Fix it with routing key centroid fallback + optionally Google API.
- Latency is broken. Fix it with pre-computation and Overpass instead of Gemini.
- BER factor is fake. Replace it with SAPS housing age proxy or the Pobal deprivation index.
- The output is a number. Make it a story.

With these fixes, v3 could be a genuinely impressive tool: any Irish address or Eircode → score in under 2 seconds with a narrative explanation and a shareable summary. That's a product. v2 was a demo.
