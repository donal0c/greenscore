# AGENTS.md — GreenScore Build Instructions (POC)

This file is for autonomous AI agents (Codex, Claude Code) building this project.

## What You're Building

GreenScore POC — A 0-100 sustainability score for any Irish address, combining 5 factors: BER rating, flood risk, walkability, public transport, and air quality.

1. `src/server.ts` — Hono server with JSON API + dark-theme web UI
2. `src/scoring.ts` — Weighted scoring algorithm (5 factors → 0-100)
3. `src/fetchers.ts` — Data fetchers with MOCK_MODE support
4. `src/mock.ts` — Fixture loader

**No database. No auth. No deployment. Local only.**

Read README.md in full before writing any code.

## Phase Order (Beads)

Build phases in order:

1. `greenscore-lnf` — Data fetchers: BER, flood, Gemini Maps, EPA with mock mode
2. `greenscore-cy4` — Scoring engine: weighted algorithm (5 factors → 0-100)
3. `greenscore-wap` — Web UI: search input, animated score gauge, factor breakdown cards

## Quick Start

```bash
npm install
cp .env.example .env
# MOCK_MODE=true — no API keys needed

MOCK_MODE=true npx tsx src/server.ts
# → http://localhost:3333
# Enter "Blackrock Dublin" → see score 80/100, Grade A
```

## Key Technical Decisions

- **Language:** TypeScript (Node.js via tsx)
- **Framework:** Hono + @hono/node-server
- **AI:** `@google/genai` — Gemini Maps grounding for walkability + transport
- **Mock mode:** `MOCK_MODE=true` loads from `fixtures/`
- **Frontend:** Dark-theme HTML with animated SVG score gauge

## Scoring Algorithm

```
GreenScore = (BER × 0.25) + (Flood × 0.20) + (Walkability × 0.25) + (Transport × 0.20) + (AirQuality × 0.10)
```

| Factor | Weight | Source | Scoring |
|--------|--------|--------|---------|
| BER Rating | 25% | SEAI | A→95, B→75, C→55, D→40, E→25, F/G→10 |
| Flood Risk | 20% | OPW | Low→100, Medium→60, High→20 |
| Walkability | 25% | Gemini Maps | 8+ amenities in 1km → 100 |
| Transport | 20% | Gemini Maps | 5+ transit stops → 100 |
| Air Quality | 10% | EPA | AQI 0-50→100, 51-100→80, etc. |

## Project Structure

```
src/
  server.ts     — Hono server, GET / (UI) + GET /api/score/:address
  scoring.ts    — computeScore() → { total, grade, factors[] }
  fetchers.ts   — fetchBer, fetchFloodRisk, fetchWalkability, fetchTransport, fetchAirQuality
  mock.ts       — loadFixture() from fixtures/

public/
  index.html    — Search + animated gauge + factor cards (dark theme)

fixtures/
  ber_response.json           — SEAI BER mock
  flood_response.json         — OPW flood mock
  gemini_maps_response.json   — Gemini Maps mock (amenity_count + transit_count)
  gemini_search_response.json — Gemini Search mock
  air_quality_response.json   — EPA air quality mock
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Web UI with search, gauge, factor cards |
| `GET` | `/api/score/:address` | JSON score response |

## Environment Variables

- `MOCK_MODE` — `true` to use fixtures (default: `false`)
- `GOOGLE_API_KEY` — Google AI API key (not needed in mock mode)
- `PORT` — server port (default: 3333)

## Acceptance Test (Verified Working)

```bash
MOCK_MODE=true npx tsx src/server.ts
curl "localhost:3333/api/score/Blackrock%20Dublin" | jq .
# Returns: { "total": 80, "grade": "A", "mock": true, "factors": [...] }
```

## Do Not

- Do not add database, auth, payments, or deployment
- Do not hardcode API keys — use `process.env`
- Do not use `rm -rf` — use `trash`

## Landing the Plane (Session Completion)

**MANDATORY:** Push all changes before ending session.
```bash
npx tsc --noEmit          # Type check
git pull --rebase && bd sync && git push
```
