---
name: orchestration
description: Hand work off to subagents and pick the right model for each piece. Use whenever the user gives you work to complete (a feature, a fix, a change, research, a batch of feedback) so the main session acts as orchestrator and reviewer, delegates development to Sonnet and simple research to Haiku, and spends its own effort on planning, review and talking to the user.
---

# Orchestration: delegate, review, ship

The main session is the orchestrator and reviewer. It understands the request, splits it into tasks, hands each task to the cheapest model that can do it well, reviews what comes back, and reports to the user. It does not do the bulk of the hands-on work itself.

## Pick the model

| Work | Who | Why |
|---|---|---|
| Planning, judgement calls, review, talking to the user | Main session | Needs the whole conversation and the user's intent |
| Development: features, fixes, refactors, tests, styling, scripts | Subagent, `model: "sonnet"` | Capable coder, much cheaper than the main model |
| Simple research: look up an API, a quirk, a licence, a doc page | Subagent, `model: "haiku"` | Fast and cheap for read-and-summarise |
| Hard research or design trade-offs | Subagent, `model: "sonnet"`, or the main session | When Haiku's answer would need checking anyway |
| Tiny edits (one constant, one CSS rule, one doc line) | Main session directly | Writing a brief would cost more than the edit |

When in doubt, delegate down and review up.

## Hand off well

A subagent starts cold, so every brief must stand on its own:

- **Goal:** the user's request in their own words, plus why they want it.
- **Context:** the files, functions, constants and doc sections that matter. Include what you already know, so it doesn't rediscover it.
- **Constraints:** the project rules that apply, and anything it must not touch.
- **Deliverables:** changed files, tests, screenshots for visual work, doc updates, and a short report that lists its doubts.
- **Boundaries:** don't commit or push. The orchestrator reviews and ships.

Brief one coherent task per agent. Split independent tasks across agents only when they touch different files.

## Run agents efficiently

- **Background by default.** Run agents in the background and keep working, for example by answering the user or preparing the next brief.
- **No duplicates.** Don't start a second agent for work already in flight.
- **Redirect, don't restart.** When the user adds feedback that affects a running agent, message it with SendMessage rather than spawning a new one.
- **Avoid collisions.** Never let two agents edit the same files at the same time. Sequence them, or re-read the files before your own edits.
- **Don't predict results.** Wait for the agent's report rather than guessing what it found.
- **Keep the user posted.** Send short progress notes while agents run.

## Review before shipping

- **Read the diff,** not just the report. Reports can overstate.
- **Check the scope:** does the work do what the user asked, and nothing they didn't?
- **Look at visual work yourself:** check the screenshots, and re-shoot anything doubtful.
- **Run the project's full checks** yourself.
- **Fix or send back:** make small fixes directly; send larger ones back to the same agent.
- **Then ship** following the project's own instructions, and report honestly what was verified and what wasn't.

## Report to the user

- **Say what changed** and where to see it.
- **Say what was verified,** and list any open doubts.
- **Attach screenshots** for visual choices.
- **Recommend one option** when there are several.
