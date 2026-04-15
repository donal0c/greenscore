## What worked well

- The bead structure was strong for sequencing the rewrite. Building foundation, data pipeline, fetchers, scoring, then UI kept the project manageable.
- The fixed fallback strategy made the composer simple and predictable once the scorer interfaces were in place.
- The runtime profile is solid on startup. With the generated data files present, the app loads its indexes in under 2 seconds on this machine.

## What was harder than expected (planning gaps)

- Several canonical source URLs in the plan had drifted. The old EPA station endpoint no longer resolved, and the original Small Area / ED download item URLs now return "item inaccessible".
- The current GTFS feed is materially smaller than the bead assumptions. The live official download produced 13,999 stops, not 40,000+.
- The housing section in the bead mixes two different examples: the raw-count sample calculates to 50, while the fixture-style 35% / 25% example calculates to 62. I kept both cases explicit in tests.
- The Blackrock Irish Grid acceptance note was approximate rather than canonical. The exact proj4 string from the plan yields an easting around 321,464, so the coordinate tests were aligned to the projection instead of the rough note.

## Any API surprises or encoding issues

- EPA: the legacy `apisidemap.epa.ie` host failed DNS resolution here. I added a fallback builder that uses the live `airquality.ie` monitor feed plus station-description heuristics for Urban/Suburban/Rural classification.
- Boundaries: the working replacement sources are ArcGIS feature services with paginated GeoJSON queries. The Electoral Division geometry is large, so it had to be streamed to disk instead of being assembled in memory.
- Pobal CSV arrived cleanly with BOM handling enabled.
- Overpass and CFRAM are the main live degradation points in practice. The live smoke run showed both can fail independently without breaking the response shape.

## Bead quality feedback

- `b1` was clear and efficient.
- `b2` needed more allowance for source drift; the older item-download links are too brittle.
- `b3` and `b4` were good, but the scorer acceptance section would benefit from removing contradictory housing examples.
- `b5` was straightforward. Playwright verification was useful and stayed headless.
- `b6` was valuable because it exposed the empty-input 404 edge case and confirmed real degraded responses under live network conditions.

## Recommended improvements for next round

- Move the current boundary source URLs into the canonical plan so future runs do not start from dead item IDs.
- Decide whether GTFS acceptance should track the live feed shape or a pre-expanded derived dataset. Right now the stop-count expectation is out of date.
- Add a small preprocessing step to simplify or quantize the Electoral Division GeoJSON; the raw file is large and startup memory can be improved.
- Consider promoting EPA station type to a first-class authoritative field if a live feed exposes it again, so the current heuristic can be retired.
- Add a dedicated server integration test for `/health`, `/api/score/:address`, and empty `/api/score` once the project stabilizes.
