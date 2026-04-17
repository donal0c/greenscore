# GreenScore v3 — Build Instructions for Codex

*Version: 3.0 | Date: 2026-04-15*

---

## What You Are Building

GreenScore v3 rates any Irish address or Eircode across 6 environmental and liveability factors. It returns a score (0–100) and grade (A+ to F) in under 5 seconds.

This is a **complete rewrite**. Remove all v2 code before starting b1.

---

## Project Location

```
~/workspace/vibes/projects/greenscore/
```

---

## Read These Files First

Before writing any code, read these files in full:

1. `PLAN.md` — product definition, scoring formulas, architecture, data sources
2. `BEADS.md` — bead-by-bead build instructions with acceptance criteria

Do NOT start coding until you have read both files. Every formula, fallback value, and type definition is in PLAN.md. BEADS.md is the build spec.

---

## Build Order

Build one bead at a time. Do not proceed until all acceptance criteria for the current bead pass.

| Bead | What | Must Pass Before |
|------|------|-----------------|
| b1 | Foundation: types, coordinates, tsconfig | — |
| b2 | Data pipeline: download + parse 4 data sources | b1 |
| b3 | Geocoding + fetchers + fixture files | b1 + b2 |
| b4 | Scoring engine: 6 factor scorers + composer | b1 + b2 + b3 |
| b5 | Hono server + dark-theme UI | b1–b4 |
| b6 | End-to-end validation | b1–b5 |

---

## Before You Start b1: Clean Up v2

```bash
# Remove all old source files
rm -rf src/ tests/ public/ scripts/
rm -f package.json tsconfig.json

# Keep these:
# - data/eircode-routing-keys.tsv (DO NOT DELETE)
# - PLAN.md, BEADS.md, AGENTS.md, README.md (DO NOT DELETE)
# - research/ directory (DO NOT DELETE)
# - first_pass_handoff.md (DO NOT DELETE)
```

---

## Canonical Truth

| Topic | Source |
|-------|--------|
| Scoring formulas | PLAN.md → Factor scoring sections |
| Type definitions | src/types.ts (b1) — defined once, never duplicated |
| Fallback values | PLAN.md → Degradation Strategy section |
| Factor weights | `WEIGHTS` constant in src/scoring/index.ts |
| API URLs | PLAN.md → Data Source URLs table |
| Worked example | PLAN.md → Blackrock example (total: 70, grade: "B") |
| Fixture values | fixtures/*.json (b3) |

---

## Key Rules (learned from v2)

1. **No Gemini for factual data.** Overpass for walkability, GTFS for transport, SAPS for housing, OPW for flood, EPA for air, Pobal for deprivation. Gemini is not used anywhere.
2. **No `fetchBer()`.** The function does not exist in v3. Housing is scored from SAPS data only.
3. **Weights are always fixed.** Never renormalise when factors are degraded. Use fallback values. `scoredFactors` is always 6.
4. **Every number must add up.** Test that `total === Math.round(sum of weighted factor scores)`.
5. **Type definitions live in src/types.ts only.** Do not inline types in other files.
6. **Approximate values in PLAN.md are approximate.** The Blackrock walkability of ~72 is a research estimate. Implement the formula (5 categories → 70) and use that. The fixture uses the formula result.
7. **EPA filter uses `SiteType = 'Current Monitoring Site'` with a space**, not a plus sign. This caused empty results in v2.
8. **Overpass query includes `way` and `relation` for parks**, not just `node`. Parks in OSM are usually polygons.
9. **Irish Grid bounding box for CFRAM:** Use `urn:ogc:def:crs:EPSG::29902` — not EPSG:4326.
10. **Streaming for GTFS:** `stop_times.txt` can be 500MB+. Never load it all into memory.

---

## Running Tests

```bash
npm test           # all tests
npm test -- tests/coordinates.test.ts   # single file
npm run build:all  # run all data pipeline scripts
npm run dev        # start dev server
```

---

## When You Finish Each Bead

After each bead is complete:
1. Run `npm test` — all tests must pass
2. Run the validation steps from BEADS.md for that bead
3. Log the bead as complete with a summary of what was built

---

## Handoff File

When you finish the full build (all 6 beads), create:
```
~/workspace/vibes/projects/greenscore/second_pass_handoff.md
```

Structure it like `first_pass_handoff.md`:
- What worked well
- What was harder than expected (planning gaps)
- Any API surprises or encoding issues
- Bead quality feedback
- Recommended improvements for next round

---

## Do Not

- Do not use Gemini for any data fetching
- Do not reuse any v2 code without reading it carefully first (it will conflict)
- Do not create a database — pre-computed JSON files only
- Do not require any API keys — all data sources are free
- Do not write code that cannot be tested in mock mode

## Bead Workflow (MANDATORY)

When you start working on a bead:
```bash
bd update <bead-id> --status in_progress
```

When you FINISH a bead (all acceptance criteria met, tests passing):
```bash
bd close <bead-id>
bd sync
git add -A && git commit -m "close: <bead-id> — <bead title>"
```

**You MUST close the bead before moving to the next one.** Work is not complete until `bd close` has run.

To see available work:
```bash
bd list          # shows open beads
bd show <id>     # shows bead detail
```
