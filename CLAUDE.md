# Notes for Claude

- Use the `orchestration` skill for any work handed over: the main session plans and reviews, Sonnet subagents develop, Haiku subagents do simple research.
- Before every commit, all of these must pass: `npx prettier --check .`, `npm run -s lint`, `npx tsc -b`, `npx vitest run`, `npm run -s build`. Never bypass the hooks (`--no-verify`).
- Keep `TODO.md` current and record design decisions in `DESIGN.md`.
- `src/game/sim/` stays pure and deterministic: no DOM, no clock, no `Math.random`.
- The game loop runs outside React; never set React state per frame.
- Visual changes get Playwright screenshots at 390x844 (phone portrait), 844x390 (phone landscape) and 1280x720. Chromium and Playwright are preinstalled; don't install them.
- No model identifiers in code, comments or commits.
- Do not put Claude session links in commit messages or pull request descriptions. The `Co-Authored-By` line is fine.
- Reviews run only when asked: `/repo-architecture-review`, `/repo-readability-review` and `/repo-performance-review`. All write to the git-ignored `reviews/` folder; do not commit or publish those reports unless asked.
