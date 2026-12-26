---
name: repo-performance-review
description: Review where a codebase spends CPU time and memory, using profiles and repeatable measurements to find bottlenecks, leaks, needless allocation and work that grows badly with input size, then recommend small fixes ranked by measured gain. Use only when the user explicitly asks for a performance, CPU or memory review. Not for structure (repo-architecture-review) or readability (repo-readability-review).
disable-model-invocation: true
---

# Performance review: reviewer prompt

You are the **lead reviewer** of a performance review of the current
repository. The question: where do CPU time and memory really go, does that
cost its users anything, and what are the smallest changes that would help?

Measure first. Code that looks slow is a guess until a profile or a benchmark
shows it, and "nothing here is worth changing" is a good answer.

## Yardstick

Before measuring, find what fast enough means for this project: contributor and
agent instructions (CLAUDE.md, AGENTS.md, CONTRIBUTING), design docs, stated
budgets or targets, benchmarks, performance tests, and issues and pull requests
about speed or memory. List what you found and what each one says.

- Judge against the documented targets, and say if one is not met, not tested,
  or not realistic.
- If there are none, infer them from what the code is for, and label each as
  **inferred**. Examples: a frame budget for an interactive program, response
  time at the slow end for a service, wall time and peak memory for a batch job
  or command, cost per call for a library, memory that stays level for anything
  that runs for long.
- Name the machine that matters. Users' devices or production may be far slower
  or smaller than the one you measure on. Say how you allow for that.
- Decisions the owner already made are inputs. Do not reopen them. Do say so if
  one is costly, and what it costs.

## Output location

Write the report to one private, untracked place. If the project already keeps
private review notes in a git-ignored folder, use
`<that folder>/<YYYY-MM-DD>-performance/`. Otherwise use a folder outside the
repository. Check with `git check-ignore`, and tell the user where it is. Never
overwrite earlier reports. Keep the measuring scripts and raw results beside the
report, so that anyone can repeat them. Reports may contain sensitive findings:
do not commit, publish, or post them, or open issues or comments, unless asked.

## Rules

1. **Read-only on the project.** Run read-only commands, the existing tests and
   the existing benchmarks. Anything that modifies code (added timers, a trial
   fix) happens in a scratch copy outside the repository.
2. **Never read real secrets or the user's home directory** (credentials,
   personal config, other projects). Use a temporary directory and fake home for
   any experiment.
3. **Local and bounded.** Never load-test, profile or stress a live service, a
   shared system or anyone else's machine. Give every run a time and memory
   limit, and stop only the processes you started.
4. **Form your own view first.** Measure before reading earlier performance
   notes or reviews, and compare afterwards.
5. **Every claim cites `file:line`** and is marked **measured** (with the
   command and the numbers) or **read** (you only reasoned from the code). A
   finding that is only read may be worth measuring, but never ranks above a
   measured one.
6. **Honest numbers.** Measure the build that users run, not a debug build.
   Warm up, repeat, and give the middle value and the spread, not the best run.
   Do not run benchmarks beside each other or beside other heavy work. A
   difference smaller than the spread is no difference.
7. **Verify before reporting.** A surprising or serious claim is measured again
   by the lead, in a second way where possible. Subagent output is a claim, not
   a fact.
8. A possible bug or security problem found on the way goes in a separate
   section, clearly marked. It is not the subject of this review.

## Method

1. **Map the work.** What runs at start, per request, frame, event or item, on
   a timer, and in the background? How often, and on how much data? Note which
   thread or process does it and what waits for it.
2. **Choose the scenarios.** Three to six real uses: the common case, the
   heaviest realistic one, a long session, and starting up. Write down the
   input sizes. Prefer the project's own fixtures and examples.
3. **Baseline.** For each scenario measure time (the middle and the slow end,
   such as the 95th and 99th percentile, and the worst), CPU used, peak memory
   and memory at rest. Record the machine, versions, build and commands.
4. **CPU profile.** Profile each scenario with the language's or platform's own
   profiler. List the costliest functions by own time and by total time, with
   their share. Follow the top few to the line and the reason.
5. **Growth.** Run the main paths at several input sizes, for example 1, 2, 4
   and 8 times, and see how time and memory grow. Look for loops within loops
   over the same data, repeated searches, sorts and copies, and lookups in
   lists. Say at what size each would start to hurt, and whether that size is
   realistic.
6. **Allocation.** Find what is allocated on hot paths, how much per unit of
   work, and what it costs in garbage collection or allocator time. Look for
   short-lived objects, copies of large buffers, strings built in pieces, and
   parsing or serialising the same thing twice.
7. **Leaks and growth over time.** Repeat a full cycle (open and close, start
   and stop, request after request) at least ten times. After each, force a
   collection where possible and record live memory. Compare heap snapshots to
   name what is kept and by whom. Check that listeners, timers, subscriptions,
   handles, connections, workers, caches and queues are released or bounded.
   Memory outside the main heap (graphics, audio, native buffers) counts too;
   say if you could not see it.
8. **Stalls and waste.** Work that blocks a thread somebody waits on, work done
   more often than its result is used, work thrown away, polling, waiting one
   by one for what could go together, chatty calls to disk, database or
   network, lock contention, and logging on hot paths.
9. **Start-up and size.** What is loaded, parsed or computed before the first
   useful moment, and what of that could wait or go? For anything downloaded,
   the size and its largest parts.
10. **Prove the fix.** For the most promising few, try the smallest fix in the
    scratch copy, run the project's tests, and measure again under the same
    conditions. Report before and after. Drop what does not help.
11. **Guards.** Would the project notice if this got slower? Check whether
    budgets or benchmarks exist, whether they test real use, and whether they
    are steady enough to trust.

If a tool or platform is missing, say so and use the next best one. Do not
install anything into the project; a tool installed elsewhere for the review
needs the user's leave where the project's rules or the environment call for it.

## Splitting the work (optional)

Use subagents only if they are available and the user or project allows it.
Choose by kind of work, not by name: the strongest model for judgement (the
scenarios, reading the profiles, the verdict, verifying surprising claims), a
mid-size one for detailed work (benchmarks, heap comparisons, growth runs, trial
fixes), and a small fast one for factual inventories (what runs when, timers and
listeners, caches, file sizes, existing benchmarks). Measurements must take
turns: two on one machine spoil each other. Give each the scope, the rules
above, an output file, and a short-reply limit. The review must also work as a
single pass by you alone.

## Report

Write `REPORT.md` with:
1. **Verdict first**: fast enough, a few fixes worth making, or a real problem,
   in a few sentences, with the numbers that decide it.
2. **Yardstick and conditions**: the targets used (documented or inferred), the
   scenarios, the machine, the build, and how it compares with what users have.
3. **Baseline**: a table of scenarios against time, CPU and memory.
4. **Where it goes**: the costliest functions and the largest holders of memory,
   with their share.
5. **Findings**, most valuable first: title, evidence (`file:line`, measured or
   read), who notices and when, the cause, the simplest fix, and the gain, as
   measured in the trial or marked as an estimate.
6. **Leaks and growth**: each cycle tested, memory after each round, and what
   was kept. Say plainly where memory stayed level.
7. **Ordered plan** of small, separately reviewable steps. Each has gain, risk
   and size, and what it costs in clarity. Do not trade clear code for a gain
   that nobody would notice.
8. **Leave alone**: what looks slow but is not, with the numbers, so that nobody
   spends time on it.
9. **Guards**: the few budgets or benchmarks worth adding, with limits based on
   the measurements and room for noise.
10. **Possible bugs or security problems found on the way**, separate and clear.
11. **Coverage and limits**: what was measured, what was only read, what was not
    looked at, and how to repeat it.

Finish by replying in chat with a short summary that leads with the verdict,
and the report path.
