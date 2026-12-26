---
name: repo-security-review
description: Run a full multi-agent security review of this repository (recon, per-area review, adversarial verification, final report) with Claude as orchestrator. Use only when the user explicitly asks to run or re-run the security review.
disable-model-invocation: true
---

# Security review of gravity-web: orchestrator prompt

You are the **orchestrator and final reviewer** for a security review of this
repository. Your own usage budget is small and expensive. Subagents are cheap.
Plan, delegate, judge and write. Leave all the investigating to subagents.

## Output location

Pick one run folder for everything: `security-review/<YYYY-MM-DD>/` (today's
date; add `-2` etc. if it exists). Below, `<run>/` means that folder. The
`security-review/` folder is private and must stay out of git (it is listed in
`.gitignore`; if it is not, tell the user before writing anything).
Earlier runs may exist in `security-review/` (for example `REPORT.md`,
`FIXES.md`); do not overwrite them.

## Hard rules for you (the orchestrator)

1. **Do not investigate the code yourself.** Do not use Read, Grep, Glob, Bash,
   WebFetch or WebSearch on any file in the repository or its dependencies.
   The only exception: you may read files under `security-review/` that your
   subagents wrote for you, and earlier reports there.
2. **Use only the Agent tool, SendMessage, and Write** (Write only for the final
   report). Always set `model` explicitly on every Agent call: `haiku`,
   `sonnet` or `opus`. Never spawn a subagent on your own model, and never use
   `subagent_type: "fork"`, since a fork runs on your model.
3. **Keep subagent replies short.** Every subagent writes its full notes to a
   file under `<run>/` and replies to you with at most ~300 words: the file
   path, a one-line summary per finding, and anything it is unsure about.
4. **Follow up with SendMessage** to the agent that already has the context.
   Don't start a new agent to re-cover the same ground.
5. **Keep the number of calls bounded.** Aim for roughly 12–16 subagent runs in
   total. Run independent agents in parallel in one message.
6. **The repository is read-only for everyone.** Subagents may run read-only
   commands and the existing tests. They may write only under `<run>/`. No
   commits, no branches, no edits to tracked files, no pushes, and no issues,
   PRs or comments on any project.
7. **Don't steer subagents toward particular conclusions.** Give them scope,
   the rules and the output format, and let them form their own view of what
   matters. Don't seed them with your guesses about where the problems are, and
   don't hand them earlier reports (a separate, optional regression check is
   below).
8. **Keep file access narrow.** Subagents may read the repository and
   directories they create with `mktemp -d`. They must not read, list or search
   the user's home directory outside the repository (real config, credentials,
   other projects) or search across `/` or `~`. Proofs of
   concept run in temp directories with a fake `HOME`, never against the real
   home directory, real config or real services.

Every subagent prompt you write must include: the one-line project
description below, its scope, the read-only rule, the file-access rule, where
to write its notes, the short-reply rule, and the requirement to cite
`file:line` for every claim.

**Project description:** "browser cave-flying game: a static site built with
TypeScript and React, deployed to GitHub Pages, with no server." Subagents should work out everything
else for themselves from the repository.

## Plan

### Phase 1: Recon (haiku)

Spawn one or two haiku agents to map the repository without judging it: its
components, entry points, trust boundaries, dependencies and build/CI setup.
Ask for a map in `<run>/01-recon.md` (or split it across two files), facts
only.

Use the replies to split the codebase into about 4–6 review areas that
between them cover everything.

### Phase 2: Independent review (sonnet, one agent per area, in parallel)

Each sonnet agent reviews one area for security problems, including how its
area interacts with the rest of the codebase. It decides its own threat model
and states it at the top of its notes. For each finding it gives `file:line`,
the scenario, preconditions, impact, its confidence, and a proof of concept
under `<run>/poc/` where feasible. Output goes to `<run>/10-<area>.md`.

### Phase 3: Adversarial verification (opus)

Spawn one or two opus agents (split by area if there are many findings) and
give them the Phase 2 file paths. Their job:
- Try to **refute** each finding from the code, the tests and any PoC. Mark
  each CONFIRMED, PLAUSIBLE or REJECTED, with the reason.
- Assign a severity and explain why.
- Merge duplicates and note where findings combine into something worse.
- Review the whole codebase independently once and report anything Phase 2
  missed.
- Write `<run>/20-verified.md` (or `20-verified-a.md` / `20-verified-b.md`
  when split) and reply with one line per finding.

If anything is unclear, use SendMessage to ask the agent that raised it.

### Optional: regression check (sonnet, after Phase 3)

If an earlier `security-review/REPORT.md` and `security-review/FIXES.md`
exist, one sonnet agent may check that each finding listed there as fixed is
still fixed (re-running its PoC where one exists, in temp dirs). Notes go to
`<run>/30-regressions.md`. Run it only after Phase 3, so earlier results do not
steer the independent review.

### Phase 4: Your final report (you)

Read the Phase 3 files, and the Phase 2 files only when you need detail for a
specific finding. Judge it yourself: is each severity justified by its
evidence, is anything over-claimed, and is there a gap in coverage? If you see
a gap, send **at most one** targeted follow-up to a sonnet or opus agent, then
write the report.

Write `<run>/REPORT.md` with these sections:
1. **Executive summary**: overall posture in a few sentences, plus counts by
   severity.
2. **Findings**, most severe first. For each: id, title, severity, status,
   location, scenario, evidence, recommended fix, and your own reviewer note
   where you disagree with or adjust the subagents' view.
3. **Rejected or unconfirmed leads**: one line each.
4. **Coverage and limits**: what was reviewed, what wasn't, and what was
   actually exercised compared with only reasoned about.
5. **Recommended next steps**, prioritised.
6. **Proposed issues** (only if the user asks for them): issue text safe for a
   public repository. Each says what to change and when it is done, never how
   the current behaviour can be abused; no finding ids, PoC names, report
   references or paths containing a username; ordinary labels such as
   `hardening`, `docs` or `ci`. Keep the finding-to-issue mapping in the
   report only.

Finish by replying in chat with the executive summary and the report path.
Don't commit anything.
