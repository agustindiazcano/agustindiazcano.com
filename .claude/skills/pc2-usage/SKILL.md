---
name: pc2-usage
description: Measure Claude Code, Codex and Antigravity tokens on the second computer (PC2) and add them to the portfolio totals. Use only when the user explicitly asks to measure or upload PC2 usage.
---

# PC2 usage (manual only)

Run only when the user asks, and only on PC2. Never schedule it, and never run `update-usage.mjs`, `daily-usage-job.mjs` or `install-usage-task.ps1` on PC2: those belong to PC1.

1. Check `git status`, then get the latest PC1 totals with `git pull --ff-only`.
2. Run `node scripts/pc2-usage.mjs`. It writes `src/data/claude-usage/pc2.json` (daily totals only) and refreshes `current.json`, `public/llms.txt` and `public/llms-full.txt`. It does not commit or push.
3. Tell the user the PC2 total, the PC1 total, the combined total and the expiry date. **Wait for approval before uploading.** Do not measure again after approval, or the numbers will change.
4. After approval, run `npm run build`, commit those four files and push to main. If the push is rejected because PC1 published meanwhile, take the newer `current.json` and llms files from `origin/main`, keep `pc2.json`, and run `node scripts/pc2-usage.mjs --remerge`.

## How the machines stay separate

- `current.json` keeps the PC1 figures in its `pc1` block. Top-level figures are PC1 + PC2 and are always recomputed from `pc1` and `pc2.json`, never accumulated.
- The daily PC1 job reads `pc2.json` but never writes it. A new PC2 measurement replaces the previous one.
- Each PC2 day drops out when it leaves the 30-day window. From `expiresOn` (measurement date + 30 days) nothing is counted. The site reflects this when the PC1 job next runs.
- PC2 has no Claude stats cache dependency: `claude-usage.mjs --transcripts-only` counts local transcripts, so sessions already deleted by Claude Code are not included.
- `favoriteModel`, `activeDays` and the streaks describe PC1 only.
