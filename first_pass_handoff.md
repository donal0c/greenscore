# First Pass Handoff

## Overall Read

The build was very achievable because the product shape was disciplined:

- one server
- one UI
- no database
- no auth
- clear factor model

That said, the project was stronger at describing the happy path than the real-world reliability path. The first pass got the app built and validated, but it also surfaced planning gaps that should be fixed before the next stage.

---

## What Worked Well

### 1. The beads were much better than average

The active beads were genuinely useful. They had:

- a clear objective
- file targets
- acceptance criteria
- test expectations
- validation steps

That made it possible to build in sequence without a lot of guesswork.

### 2. The product contract was clear

`PLAN.md`, `BEADS.md`, and `AGENTS.md` did a good job on:

- factor weights
- source systems
- coordinate conversion requirements
- expected fixture set
- error-handling intent

The coordinate-system warnings were especially helpful because that is exactly the sort of thing that causes silent bad results.

### 3. Mock-mode development was well scoped

The fixture-first path was a good decision. It made it possible to:

- build deterministically
- add broad test coverage quickly
- isolate implementation mistakes from external API variability

### 4. The phased structure was sensible

The bead order made sense:

- foundation
- fetchers
- scoring
- server/UI
- polish/validation

That sequencing matched the real dependency graph closely.

---

## Where The Plan Was Strong But Slightly Misaligned

### 1. There was an inconsistency between degradation strategies

Two different fallback philosophies appeared across the docs:

- one version said weights should be renormalised when a factor fails
- another said weights should stay fixed and fallback scores should be used

The later bead guidance was clearer, and that is what was implemented:

- fixed weights
- per-factor fallback scores
- `degraded: true` when fallbacks are used

For the next planning pass, this should be described once, in one place, and reused everywhere.

### 2. Some “reference values” were approximate enough to mislead tests

The coordinate examples in the planning docs were directionally useful, but not precise enough to be treated as exact assertions. Real `proj4` output for TM75/Irish Grid did not line up with the rough sample coordinates in the docs.

Recommendation:

- keep approximate values clearly labeled as approximate
- include one canonical expected conversion sample generated from the actual projection definition used by the app

### 3. “Real mode validation” was treated as a final check, but it should have been a design input

The live APIs did not just validate the app. They changed what “done” should mean:

- grounded Gemini calls are much slower than mock mode
- some public APIs are picky about exact query encoding
- geocoding coverage is weaker than the happy path suggested

These were not just validation details. They materially affect architecture and reliability.

---

## Major Gaps Exposed By The First Pass

### 1. Eircode support is a major product gap

This is the biggest issue found in the first pass.

The current app relies on a single geocoder:

- Nominatim

That works for many Irish places and some Eircodes, but not reliably enough. During live validation:

- `A94 VP03` worked
- `P51 Y070` did not work
- direct Nominatim queries for both `P51 Y070` and `P51Y070` returned `[]`

This means the current plan overestimates practical Eircode support.

This is a planning gap, not just an implementation gap.

If the product promise is “any Irish address or Eircode,” then single-provider geocoding is not enough.

Next planning stage should explicitly require:

1. primary geocoder
2. postcode/Eircode fallback geocoder
3. query normalization rules for Irish postcodes
4. tests for multiple real Eircodes across counties
5. success criteria for “acceptable Eircode coverage”

### 2. Geocoding resilience was underspecified in general

The plan covered:

- valid address
- invalid address
- class filtering

But it did not fully cover:

- village-only queries
- townland/rural queries
- ambiguous place names
- postcode failures
- retry/fallback between providers

The next plan should treat geocoding as a subsystem, not a single request.

### 3. Live Gemini latency is a real product concern

In mock mode the system is fast. In real mode, grounded Gemini calls were much slower:

- BER/search calls could take well over 10 seconds
- maps-grounded calls could take around 20-30 seconds

The original timeout assumptions were too aggressive for live usage. A 10-second ceiling caused unnecessary degraded responses even when the service was working.

The next planning stage should explicitly define:

- acceptable real-mode latency
- timeout budgets per factor
- whether partial streaming/progressive UI is needed
- whether a “results are still loading” pattern is preferable to a single blocking request

### 4. EPA query encoding details mattered more than expected

The EPA endpoint itself was fine, but a subtle query encoding detail caused empty results:

- using `Current+Monitoring+Site` in the filter path led to zero returned stations in code
- using `Current Monitoring Site` fixed it

This is a good reminder that live-service examples in planning docs should be tested end to end from the actual runtime environment, not just visually copied.

### 5. Real-mode success criteria were too soft

The plan said real mode should be validated, but it did not define:

- which failures are acceptable
- which degraded states are acceptable
- what percentage of sample queries must succeed
- whether an address found but partially degraded counts as pass or fail

That ambiguity matters a lot when external dependencies are involved.

---

## Bead Quality Feedback

### What was good about the beads

The beads were well fleshed out overall. They gave enough detail to build confidently. Compared to many project plans, they were strong.

Best aspects:

- clear sequence
- detailed acceptance criteria
- explicit test lists
- useful implementation notes

### Where the beads should improve

The main missing piece was “robustness acceptance,” especially for the real-world input surface.

The beads should have included stronger requirements around:

- Eircode coverage
- rural geocoding
- ambiguous address handling
- multi-provider fallback strategy
- live latency expectations

Right now the beads are strong for building the first complete version, but not strong enough for defining operational quality.

---

## Recommended Improvements For The Next Planning Stage

### 1. Add a dedicated geocoding bead or sub-bead

Geocoding is too important to remain a thin part of the fetcher bead.

That new planning section should define:

- provider priority order
- fallback behavior
- Eircode normalization
- sample coverage set
- expected failure messaging

### 2. Define a live validation matrix

Add a small but explicit table of real queries that must be tested.

Recommended categories:

- Dublin suburb
- Eircode that is known to work
- Eircode that fails in provider A but works in provider B
- village
- rural town
- coastal town
- inland flood-negative town

For each one, define what “pass” means.

### 3. Distinguish “build complete” from “product-ready”

This first pass produced a complete system.

But the next planning stage should separate:

- feature completeness
- input robustness
- operational quality

That will stop the team from conflating “we built all five factors” with “the product promise is fully reliable.”

### 4. Add performance/latency requirements

The next plan should say whether:

- 30-35 second live responses are acceptable
- async job patterns are preferred
- loading states should show factor-by-factor progress
- caching is allowed

Without that, it is hard to know whether the current live performance is acceptable or just tolerated.

### 5. Tighten the docs around canonical truth

The docs are good, but some details conflicted or were approximate in ways that could be mistaken for exact values.

Recommendation:

- one canonical degradation strategy
- one canonical set of coordinate test values
- one canonical definition of real-mode success

---

## Suggested Next-Stage Priorities

### Priority 1

Fix geocoding robustness:

- add Eircode fallback provider
- normalize Eircode formatting
- add broader Irish address coverage tests

### Priority 2

Improve real-mode UX:

- better messaging for slow live calls
- clearer degraded-state explanation
- possibly progressive factor loading

### Priority 3

Strengthen real validation:

- create a reproducible live smoke-test list
- document acceptable output ranges and acceptable degraded states

### Priority 4

Consider light caching:

- geocoding responses
- EPA stations
- possibly area BER lookups

This would improve both reliability and speed without changing the product shape.

---

## Bottom Line

The first pass was successful:

- the app was built
- the tests are strong
- the UI works
- live mode works for real addresses and villages

But the planning gap around Eircodes is significant. If the next planning stage does not explicitly address multi-provider geocoding and real-mode robustness, we will be polishing a product that still misses one of its most important promises.

The next plan should focus less on “can we compute the score?” and more on “can users reliably reach scoring with real Irish inputs?”
