# GreenScore v2 — Process Notes

## The Validated Process (10 rounds, 2026-04-14)

### Phase 1: Research
- Hit REAL APIs, not docs — actually make the calls
- Document: exact URLs, request format, response shapes (paste real JSON), gotchas, edge cases
- Test urban/suburban/rural — different locations surface different problems
- Save everything to `research/api-deep-dive.md`

### Phase 2: Plan
- PLAN.md: product definition, scoring logic with formulas, architecture, tech decisions
- BEADS.md: self-sufficient build phases, each with:
  - Objective, dependencies, files to create
  - Acceptance criteria (testable, with exact expected values)
  - Test requirements (every edge case)
  - Validation steps (commands to run)
  - Implementation notes (paste API details so Codex doesn't re-research)
- AGENTS.md: build instructions for Codex
- README.md: what it does, how to run it

### Phase 3: Validate (the loop)
1. Remove ALL old code (stale files create contradictions)
2. Run `codex exec --full-auto` with read-only prompt
3. Codex reviews each bead: YES/NO, quality 1-10, specific blockers with line numbers
4. Fix every contradiction Codex flags
5. Re-run validation
6. Repeat until all beads get YES

### What Codex Catches That Humans Miss
- Example math that doesn't add up (weighted scores summing wrong)
- Type definitions missing fields referenced elsewhere
- Test expectations that don't match scoring formulas
- Stale terminology from earlier iterations
- Inconsistent function signatures (address vs county)
- Comments that say one thing while code says another

### Anti-Patterns We Discovered
- Mock data teaches nothing — always use real APIs
- Jumping to code before the plan is validated wastes time
- Coarse scoring bands AND precise formulas = guaranteed contradiction
- "Normalise weights on null" is complex and error-prone — fallback values are simpler
- Having v1 code in the repo while writing v2 docs confuses everything

### Key Numbers
- 10 validation rounds to reach Codex YES
- 6 original blockers → 4 new → 4 more → 1 more → 1 typo → YES
- ~2 hours from first research to validated plan
- b1 hit 9/10 by Round 2 and stayed there (foundations are easy to spec)
- b3 (scoring) was hardest to get right (most cross-cutting logic)

## Handoff Protocol (added 2026-04-15)

### Why
Codex sees things Forge doesn't — real API failures, encoding issues, latency problems, coverage gaps. The handoff file is how that knowledge flows back into the planning cycle. Without it, we'd keep shipping the same blind spots.

### Rules
1. **Codex ALWAYS creates a handoff file** after each build round
2. **Files are sequential, never overwritten**: `first_pass_handoff.md`, `second_pass_handoff.md`, etc.
3. **Forge checks for new handoffs** — compares filenames against last known read
4. **Every gap in the handoff triggers research** — not just a doc edit, but actual API testing
5. **Research feeds into new/updated beads** — with the same quality bar (self-sufficient, testable)
6. **Updated beads go through multi-round Codex validation** — same loop as before
7. **Then Codex builds again** → new handoff → repeat

### The Automation Path
Eventually this becomes a cron:
1. Check for new handoff files in project dir
2. Read and parse gaps
3. Spawn research sub-agent for each gap
4. Update beads from research findings
5. Run Codex validation loop
6. When validated, notify Donal that it's ready for another Codex build
7. Donal kicks off Codex → new handoff → loop continues

### What Goes in a Handoff
- What worked well (keep these patterns)
- What was harder than expected (planning gaps)
- Major bugs or failures found during build
- Real API issues (encoding, latency, coverage)
- Bead quality feedback (what was clear vs ambiguous)
- Recommended improvements for next round
- Suggested next-stage priorities

### What Forge Does With a Handoff
1. Read it fully — don't skim
2. For each gap: research deeply (hit real APIs, test edge cases)
3. Assess: is this a bead fix, a new bead, or an architecture change?
4. Update planning docs accordingly
5. Run full Codex validation until YES
6. Report to Donal when ready

## GreenScore v3 — Second Pass Handoff Lessons (2026-04-15)

### What Worked
- Bead structure was strong for sequencing
- Fixed fallback strategy made scoring simple and predictable
- App loads indexes in <2 seconds

### Key API Drift Issues
- `apisidemap.epa.ie` DNS failed — needed fallback to airquality.ie feed
- OSi boundary item URLs returned "item inaccessible" — needed ArcGIS feature service replacements
- GTFS feed has ~14k stops (beads assumed 40k+) — acceptance should track live feed shape

### What to Improve in Future Plans
1. **Source URLs drift** — put canonical URLs in the plan but expect them to break. Include fallback discovery instructions.
2. **GTFS stop count** — don't hardcode expected counts, use ranges or "≥ N" thresholds
3. **Boundary files are large** — Electoral Division GeoJSON needs streaming/simplification for startup memory
4. **EPA station classification** — current solution uses heuristics since live feed doesn't expose Urban/Suburban/Rural cleanly. Promote to first-class if a better source appears.
5. **Housing examples** — avoid having two different example calculations for the same factor (raw counts vs percentages). Pick one canonical example.

### User Feedback: "Boring"
- v3 scored ~7/10 technically but the output is "boring as a user"
- A score number + factor bars isn't compelling enough to share or pay for
- Future products need a STORY, not just a number
- Example: "27 cafes within 1km, DART station 3-min walk, but 75 flood zones nearby — your home scores better than 73% of Irish properties"
- The data is good; the presentation needs to become editorial, not analytical

### APIs Confirmed Working (v3, 2026-04-15)
| API | Endpoint | Auth | Status |
|-----|----------|------|--------|
| Overpass | kumi.systems / overpass-api.de / private.coffee | None | ⚠️ Inconsistent, needs retry |
| NTA GTFS | transportforireland.ie/transitData/Data/GTFS_All.zip | None | ✅ 184MB, ~14k stops |
| CSO SAPS 2022 | cso.ie/en/media/csoie/census/census2022/SAPS_2022_Small_Area_UR_171024.csv | None | ✅ 18,919 SAs |
| Pobal HP 2022 | data.gov.ie resource 0806f07b... | None | ✅ 3,420 EDs |
| OPW CFRAM | floodinfo.ie/geoserver/wfs | None | ✅ Irish Grid CRS |
| EPA Stations | airquality.ie feed (fallback) | None | ✅ ~74 stations |
| GeoNames | download.geonames.org/export/zip/IE.zip | None | ✅ 139 routing keys |
| Nominatim | nominatim.openstreetmap.org | None | ✅ 1 req/sec limit |
