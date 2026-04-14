# GreenScore — Ireland Property Sustainability Rating

> A 0–100 sustainability score for any Irish address or Eircode, combining building energy performance, flood risk, walkability, public transport access, and air quality.

**Status:** POC Build  
**Stack:** Hono + @google/genai + TypeScript  
**Scope:** Local POC. No pre-computation, no widget, no B2B API.

---

## Quick Start

```bash
# Copy env file
cp .env.example .env
# Edit .env — set GOOGLE_API_KEY or use MOCK_MODE for dev

# Install dependencies
npm install

# Run with mock data (no API key needed)
MOCK_MODE=true npx tsx src/server.ts

# Open browser → http://localhost:3333
# Enter "Blackrock Dublin" → see score 80/100 with 5 factor breakdown
```

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Web UI — search + score gauge + factor breakdown |
| `GET` | `/api/score/:address` | JSON score for an address |

### Example

```
GET /api/score/Blackrock%20Dublin

{
  "address": "Blackrock Dublin",
  "total": 80,
  "grade": "A",
  "mock": true,
  "factors": [
    { "name": "BER Rating", "weight": 25, "raw_score": 55, "weighted": 14, ... },
    { "name": "Flood Risk", "weight": 20, "raw_score": 100, "weighted": 20, ... },
    { "name": "Walkability", "weight": 25, "raw_score": 88, "weighted": 22, ... },
    { "name": "Transport", "weight": 20, "raw_score": 80, "weighted": 16, ... },
    { "name": "Air Quality", "weight": 10, "raw_score": 80, "weighted": 8, ... }
  ]
}
```

---

## Scoring Algorithm

```
GreenScore = (BER × 0.25) + (Flood × 0.20) + (Walkability × 0.25) + (Transport × 0.20) + (AirQuality × 0.10)
```

### Factors & Weights

| Factor | Weight | Data Source |
|--------|--------|-------------|
| BER (Building Energy Rating) | 25% | SEAI BER Research Tool |
| Flood Risk | 20% | OPW / GeoHive |
| Walkability | 25% | Gemini Maps — amenity count within 1km |
| Public Transport | 20% | Gemini Maps — transit stops within 1km |
| Air Quality | 10% | EPA (default 70 if unavailable) |

### Per-Factor Scoring

**BER (0–100)** — maps area average rating:
- A1/A2/A3 → 95 | B1/B2/B3 → 75 | C1/C2/C3 → 55
- D1/D2 → 40 | E1/E2 → 25 | F/G → 10 | Unknown → 50

**Flood Risk (0–100)**
- In flood zone → 20 | Low → 100 | Medium → 60 | High → 20

**Walkability (0–100)**
- 8+ amenities within 1km → 100 (scales proportionally)

**Transport (0–100)**
- 5+ transit stops nearby → 100 (scales proportionally)

**Air Quality (0–100)**
- AQI 0-50 → 100 | 51-100 → 80 | 101-150 → 60 | 151-200 → 40 | 200+ → 20

---

## Project Structure

```
src/
  server.ts      — Hono server, serves UI + /api/score/:address
  scoring.ts     — Weighted scoring algorithm
  fetchers.ts    — Data fetchers (BER, flood, Gemini Maps, EPA) with mock mode
  mock.ts        — Fixture loader for MOCK_MODE

public/
  index.html     — Search UI, animated score gauge, factor breakdown cards

fixtures/
  ber_response.json          — SEAI BER mock data
  flood_response.json        — OPW flood zone mock data
  gemini_maps_response.json  — Gemini Maps walkability + transit mock
  air_quality_response.json  — EPA air quality mock data
```

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `MOCK_MODE` | `false` | Use fixture data (no API keys needed) |
| `GOOGLE_API_KEY` | — | Google AI API key for real Gemini Maps calls |
| `PORT` | `3333` | Server port |

---

## Prerequisites (Human Setup — Real Mode)

1. `cp .env.example .env`
2. Set `GOOGLE_API_KEY` to a valid Google AI API key
3. For SEAI BER data: access via data.gov.ie API
4. For OPW flood data: access via GeoHive WFS API

For development: `MOCK_MODE=true` uses fixture data, no API keys needed.
