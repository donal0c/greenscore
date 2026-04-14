# Post Implementation Handoff

## What Worked Well

- The project scope was tight and practical: 3 beads, 1 API, 1 UI, no database, no auth, no deployment.
- `README.md` carried the real product contract well, especially:
  - the exact scoring weights
  - the factor scoring rules
  - the mock-mode acceptance example for `Blackrock Dublin`
- The acceptance target of `80 / A` in mock mode made validation straightforward and removed ambiguity.
- The repo structure was simple enough that implementation could move continuously without needing major architectural decisions.

## What Was Harder Than It Needed To Be

- The active Beads were a bit too high level.
  - They described the module and general goal.
  - They did not include enough acceptance detail to stand alone.
- Older closed beads in `.beads` described broader and different product versions.
  - They did not block implementation.
  - They did create noise and could confuse an agent reading issue history quickly.
- There was no test harness installed up front.
  - I added Vitest, jsdom support, and the initial test structure during implementation.
- The end-of-session instruction says to push changes, but the repo had no git remote configured.
  - That made the "land the plane" step impossible from this environment.

## Recommendations For Next Time

### 1. Make Each Bead Self-Sufficient

Each bead should include:

- objective
- files expected to change
- exact acceptance criteria
- test requirements
- validation requirements

Suggested bead structure:

```md
## Objective
Implement `src/scoring.ts` with weighted scoring for 5 factors.

## Acceptance Criteria
- Returns `{ total, grade, factors, mock }`
- `Blackrock Dublin` in mock mode returns `80` and grade `A`
- Factor weights match README
- Unknown BER defaults to `50`

## Tests Required
- Unit tests for score mapping
- Boundary tests for grade thresholds
- Acceptance case for mock fixture data

## Validation Required
- `npm test`
- `npm run typecheck`
- browser validation of rendered result
```

### 2. Encode Bead Dependencies

This project naturally had ordering:

- `greenscore-lnf` -> `greenscore-cy4` -> `greenscore-wap`

That dependency chain was clear in `AGENTS.md`, but not strongly enforced in the Beads themselves. Adding dependencies would reduce drift and make sequencing more explicit.

### 3. Add Definition Of Done To Every Bead

Recommended done criteria:

- implementation complete
- tests added or updated
- typecheck passing
- browser-validated if user-facing
- docs updated if behavior changed

### 4. Decide Real-Mode Expectations Up Front

For this POC, mock mode was enough to fully complete the app. For future projects, state clearly whether:

- real integrations must be fully working
- graceful fallback behavior is acceptable
- mock mode is the primary acceptance path

This matters a lot for external APIs.

### 5. Install The Default Test Stack At Project Start

Helpful baseline:

- `vitest`
- `jsdom`
- `npm test` script
- `npm run typecheck` script

That removes setup friction and keeps momentum high from bead one.

### 6. Make Browser Validation A First-Class Requirement

If browser validation is expected, say so directly in the planning docs and bead definitions.

Suggested wording:

- "User-facing beads must be validated in a real browser before completion."
- "If issues are found, fix and re-validate before moving on."

That mirrors the workflow you wanted and makes it explicit for future agents.

### 7. Reduce Historical Tracker Noise

If older beads are no longer relevant, consider:

- archiving them
- tagging them as legacy
- moving them out of the active local issue context

That would make the current product direction easier to parse quickly.

### 8. Add A Tiny UX Direction Note

Even one sentence helps:

- "Aim for a premium dark environmental dashboard feel"
- "Prefer bold, editorial UI over generic card SaaS"

I was able to infer a direction, but a short visual thesis up front would make future UI work even sharper.

### 9. Ensure Git Remote Exists If Push Is Mandatory

If the process requires:

- `git pull --rebase`
- `bd sync`
- `git push`

then a configured remote should exist before implementation starts. In this run there was no remote, so that final step could not be completed.

## Recommendations Specific To This Repo

- Keep the current acceptance example in the README. It is very valuable.
- Keep mock fixtures stable so tests remain deterministic.
- Preserve the split between:
  - fetchers
  - scoring
  - server
  - client rendering
- If the app grows, consider moving the client script to TypeScript and bundling it, but it is not necessary yet.

## Suggested Standard Workflow For Similar Projects

1. Read `README.md` and `AGENTS.md`
2. Verify active beads only
3. Install/verify test harness
4. Build bead 1 with tests
5. Build bead 2 with tests
6. Build bead 3 with tests
7. Run typecheck and full tests
8. Validate in real browser
9. Fix browser issues
10. Re-validate
11. Update docs
12. Push only if remote is configured

## Final Takeaway

The project was very buildable because the product scope was disciplined. The main improvement would be making the Beads carry more of the acceptance contract directly, so an agent can rely less on inference and move even faster with less context gathering.
