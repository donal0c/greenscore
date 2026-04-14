## Prerequisites (Human Setup)
Before Codex can build this, a human must:
1. Copy .env.example to .env
2. Set GOOGLE_APPLICATION_CREDENTIALS to the path of a valid GCP service account JSON
   (On Donal's machine: ~/gcp-keys/vertexai.json)
3. The service account must have access to Vertex AI on project alludiumai-backend

For development without credentials, set MOCK_MODE=true to use fixture data.

---

# GreenScore — Ireland Property Sustainability Rating (POC)

> A 0–100 sustainability score for any Irish address or Eircode, combining building energy performance, flood risk, walkability, public transport access, and air quality.

**Status:** POC Build  
**Tech stack:** Python FastAPI + google-genai SDK + inline HTML frontend  
**Scope:** Local POC only. No pre-computation, no widget, no B2B API, no Stripe.

---

## POC Scope

1. User enters an Eircode or Irish address in a web UI
2. Backend calculates GreenScore (0–100) across 5 factors
3. Score + per-factor breakdown displays with an animated gauge

---

## Scoring Algorithm

### Factors & Weights

| Factor | Weight | Data Source |
|--------|--------|-------------|
| BER (Building Energy Rating) | 25% | SEAI / data.gov.ie |
| Flood Risk | 20% | OPW / GeoHive |
| Walkability | 25% | Gemini Maps grounding |
| Public Transport | 20% | Gemini Maps grounding |
| Air Quality | 10% | EPA (default 70 if unavailable) |

### Exact Formula

```
GreenScore = (BER_score × 0.25) + (Flood_score × 0.20) + (Walk_score × 0.25) + (Transport_score × 0.20) + (AQ_score × 0.10)
```

### Per-Factor Scoring

**BER Component (0–100)**

Map area average BER rating to score:
```
A1/A2/A3 → 95
B1/B2/B3 → 75
C1/C2/C3 → 55
D1/D2    → 40
E1/E2    → 25
F/G      → 10
Unknown  → 50 (default)
```

**Flood Risk (0 or 100)**
```
In OPW flood zone → 0
Not in flood zone → 100
Unknown           → 70 (default)
```

**Walkability (0–100)**

Gemini Maps grounding counts amenities (shops, cafes, parks, schools, pharmacies) within 1km:
```
20+ amenities → 100
15–19         → 85
10–14         → 70
5–9           → 50
1–4           → 30
0             → 10
```

**Public Transport (0–100)**

Gemini Maps grounding counts transit stops (bus, DART, Luas, train) within 1km:
```
5+ stops  → 100
3–4 stops → 85
2 stops   → 65
1 stop    → 45
0 stops   → 10
```

**Air Quality (0–100)**

EPA data if available, else default 70.

### Example: Blackrock, Dublin

```
BER:       65  (area avg B2/B3)
Flood:    100  (not in flood zone)
Walkability: 80  (15 amenities within 1km)
Transport: 85  (3-4 stops: DART + multiple buses)
Air:       70  (EPA default)

GreenScore = (65 × 0.25) + (100 × 0.20) + (80 × 0.25) + (85 × 0.20) + (70 × 0.10)
           = 16.25 + 20.0 + 20.0 + 17.0 + 7.0
           = 80.25 ≈ 80
```

> **Acceptance criteria:** Enter "Blackrock Dublin" → GreenScore ~72–80/100 with breakdown BER: 65, Flood: 100, Walkability: 80, Transport: 85, Air: 70

---

## Tech Stack

- **Backend:** Python FastAPI
- **AI/Maps:** google-genai SDK (`gemini-3.1-pro-preview`, `location=global`) with Maps grounding tool
- **Auth:** `GOOGLE_APPLICATION_CREDENTIALS` pointing to GCP service account JSON
- **Frontend:** Inline HTML served by FastAPI (no separate build step)

---

## Project Structure

```
greenscore/
├── README.md
├── requirements.txt
├── .env.example
├── main.py              # FastAPI app + inline HTML frontend
├── scorer.py            # Weighted scoring algorithm
├── fetchers/
│   ├── ber.py           # SEAI/data.gov.ie BER data
│   ├── flood.py         # OPW/GeoHive flood risk
│   ├── maps.py          # Gemini Maps — walkability + transport
│   └── air_quality.py   # EPA air quality (or default 70)
└── tests/
    └── test_scorer.py
```

---

## Gemini Maps Integration

Uses `gemini-3.1-pro-preview` with Maps grounding tool via Vertex AI:

```python
from google import genai
from google.genai import types

client = genai.Client(
    vertexai=True,
    project="alludiumai-backend",
    location="global",
)

response = client.models.generate_content(
    model="gemini-3.1-pro-preview",
    contents=f"Count the number of amenities (shops, cafes, parks, schools, pharmacies) within 1km of {address} in Ireland.",
    config=types.GenerateContentConfig(
        tools=[types.Tool(google_maps=types.GoogleMapsConfig())],
    ),
)
```

---

## Build Phases (Beads)

See active beads for current phase status.

### Phase 1 — Scoring Engine
Data fetchers for all 5 factors: BER, Flood, Walkability (Gemini Maps), Transport (Gemini Maps), Air Quality.

### Phase 2 — Score Calculator
Weighted algorithm producing 0–100 output with per-factor breakdown dict.

### Phase 3 — Web UI
FastAPI route serving inline HTML with: search input, animated score gauge (SVG/CSS), factor breakdown cards.

---

## Running Locally

```bash
# Install deps
pip install -r requirements.txt

# Set env vars
cp .env.example .env
# Edit .env with your GCP credentials path

# Start server
uvicorn main:app --reload --port 8080

# Open browser
open http://localhost:8080
```

---

## Data Sources

| Factor | Source | URL |
|--------|--------|-----|
| BER | SEAI / data.gov.ie | https://ndber.seai.ie/BERResearchTool/ber/search.aspx |
| Flood Risk | OPW / GeoHive | https://gis.epa.ie/EPAMaps/FloodRisk or OPW CFRAM |
| Walkability | Gemini Maps grounding | Vertex AI |
| Transport | Gemini Maps grounding | Vertex AI |
| Air Quality | EPA | https://airquality.ie |

---

## Environment Variables

See `.env.example` for all required vars.

## Running with Mock Data (for development/testing)
Set `MOCK_MODE=true` in your .env to use fixture data instead of live APIs.
This allows building and testing the full UI without Gemini credentials or network access.
