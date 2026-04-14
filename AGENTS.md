# Agent Instructions

This project uses **bd** (beads) for issue tracking. Run `bd onboard` to get started.

## Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --status in_progress  # Claim work
bd close <id>         # Complete work
bd sync               # Sync with git
```

## Landing the Plane (Session Completion)

**When ending a work session**, you MUST complete ALL steps below. Work is NOT complete until `git push` succeeds.

**MANDATORY WORKFLOW:**

1. **File issues for remaining work** - Create issues for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **PUSH TO REMOTE** - This is MANDATORY:
   ```bash
   git pull --rebase
   bd sync
   git push
   git status  # MUST show "up to date with origin"
   ```
5. **Clean up** - Clear stashes, prune remote branches
6. **Verify** - All changes committed AND pushed
7. **Hand off** - Provide context for next session

**CRITICAL RULES:**
- Work is NOT complete until `git push` succeeds
- NEVER stop before pushing - that leaves work stranded locally
- NEVER say "ready to push when you are" - YOU must push
- If push fails, resolve and retry until it succeeds


## ⚠️ Gemini Model Trust Rule

**DO NOT trust your training data for Gemini model names or capabilities.** Models ship faster than training data updates.

Read `~/workspace/vibes/gemini-maps-explorer/GEMINI_MODELS.md` for verified working models on our Vertex AI project (alludiumai-backend).

**Verified working (2026-03-29):**
- `gemini-3.1-pro-preview` — flagship reasoning. **REQUIRES location=global**
- `gemini-3-flash-preview` — fast + capable. **REQUIRES location=global**
- `gemini-2.5-flash` — workhorse, works on global and us-central1
- `gemini-2.5-pro` — previous-gen flagship, works on both locations

**Client setup (Python):**
```python
from google import genai
client = genai.Client(vertexai=True, project="alludiumai-backend", location="global")
```

**Auth:** `GOOGLE_APPLICATION_CREDENTIALS=~/gcp-keys/vertexai.json` — Vertex AI service account only. No AI Studio keys.
