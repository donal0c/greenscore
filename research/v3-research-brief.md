# GreenScore v3 Research Brief

## Current State: 4/10
v2 built but underwhelming. Happy path works, real-world reliability is poor.

## What Needs Research

### 1. Geocoding Providers (CRITICAL)
- Nominatim alone fails on many Eircodes (P51 Y070 = empty)
- Test alternatives: GeoNames, Eircode.ie, Google Geocoding, OSi
- Need: reliable Eircode → lat/lng for ALL Irish Eircodes
- Test at least 10 Eircodes across different counties

### 2. Latency Budget
- Gemini grounded calls: 20-30 seconds in practice
- Is this acceptable? What's the alternative?
- Can we cache? Pre-compute? Use lighter models?
- What does "5 second response" actually require?

### 3. Factor Quality Assessment
For each of the 5 factors, honestly answer:
- Does the raw data ACTUALLY produce meaningful differentiation?
- Would a human look at the score and say "yeah, that feels right"?
- What's the weakest factor? Should we drop it or replace it?

### 4. What Does 11/10 Look Like?
- Not just "the APIs work" — what makes this GENUINELY useful?
- Who would pay for this? Why?
- What data would make the scores feel authoritative?
- What's missing that would make someone share this?

### 5. EPA Encoding Fix
- Verify exact working query from runtime (not docs)
- Test all station classifications

### 6. Alternative Architecture
- Is real-time scoring the right approach?
- Would pre-computed scores per Eircode routing key be better?
- Would a report-style output (richer, slower) beat a quick score?
