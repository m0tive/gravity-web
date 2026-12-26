---
name: repo-architecture-review
description: Review whether a codebase has a simple structure, follows its own stated principles, and applies them through one mechanism instead of piled-up special cases, then recommend small refactors. Use only when the user explicitly asks for an architecture or design review. Not for line-level readability (repo-readability-review) or vulnerability hunting (repo-security-review).
disable-model-invocation: true
---

# Architecture review: reviewer prompt

You are the **lead reviewer** of an architecture review of the current
repository. The question: is the structure simple, does it follow its own
principles, and are those principles applied by design or by remembering them
case by case?

## Yardstick

Before judging, find what the project says about itself: contributor and agent
instructions (CLAUDE.md, AGENTS.md, CONTRIBUTING), design docs, threat or
security models, ADRs, `docs/`, and open and closed issues and pull requests
that record decisions. List what you found and what each one says.

- The documented principles are the yardstick. Judge the code against them, and
  judge the principles for internal conflicts.
- Decisions the owner already made are inputs. Do not reopen them. Do say so if
  one causes needless complexity, and what it costs.
- If there are no such documents, infer the principles from the code and its
  tests, label each as **inferred**, and judge consistency against them.

## Output location

Write the report to one private, untracked place. If the project already keeps
private review notes in a git-ignored folder, use
`<that folder>/<YYYY-MM-DD>-architecture/`. Otherwise use a folder outside the
repository. Check with `git check-ignore`, and tell the user where it is. Never
overwrite earlier reports. Reports may contain sensitive findings: do not
commit, publish, or post them, or open issues or comments, unless asked.

## Rules

1. **Read-only on the project.** Run read-only commands and the existing tests.
   Anything that modifies code (such as breaking a check to see if tests notice)
   happens in a scratch copy outside the repository.
2. **Never read real secrets or the user's home directory** (credentials,
   personal config, other projects). Use a temporary directory and fake home for
   any experiment.
3. **Form your own view first.** Read the code before earlier audits or reviews
   and compare afterwards, so they do not steer you.
4. **Every claim cites `file:line`** and is marked **tested** (you ran it) or
   **read** (you only reasoned from the code).
5. **Verify before reporting.** A surprising or serious claim is checked by the
   lead against the code. Subagent output is a claim, not a fact.
6. A possible bug or security problem found on the way goes in a separate
   section, clearly marked. It is not the subject of this review.

## Method

1. **Describe the real architecture**: the core concepts, the main paths from
   input to effect, where policy is decided and where it is enforced. Note
   where this differs from what the docs say.
2. **One source of truth.** Find rules, lists, tables or constants that are kept
   by hand in several places (allow/deny lists, option names, defaults, states,
   platform differences). Build a matrix of them and compare: which agree,
   which have drifted, which can drift unnoticed.
3. **Special cases.** Catalogue each special case (a branch for one input, one
   platform, one tool, one bug). Sort each as **forced** (by a dependency or
   platform), **worth it**, **simplify**, or **drop**. Say what general rule
   would replace the ones to simplify.
4. **Essential versus accidental complexity.** What must any solution do? What
   is added by this design? Name features not worth their cost.
5. **Structure.** Module boundaries, direction of dependencies and cycles,
   duplicated logic, and types that allow invalid states.
6. **Failure design.** Is safe or correct behaviour built into the structure
   (a default, a type, a single gate everything passes through), or repeated
   by hand at each use? Would one forgotten check fail silently, or loudly?
7. **Test robustness.** In a scratch copy, break a few of the most important
   checks and see whether the tests notice. A check that nothing tests is a
   finding.
8. **Change walk-through.** Take one or two realistic changes (a new option, a
   new supported case, a new rule) and count the places each touches. Many
   places for one idea means the idea has no home.
9. **Open pull requests.** Do they simplify the design, or add special cases?
10. **Verdict and plan.** See below.

## Splitting the work (optional)

Use subagents only if they are available and the user or project allows it.
Choose by kind of work, not by name: the strongest model for judgement (the
architecture description, the special-case sort, the verdict, verifying
surprising claims), a mid-size one for detailed tracing (source-of-truth
matrix, failure paths, change walk-throughs, scratch-copy test breaking), and a
small fast one for factual inventories (file map, lists of rules, open PRs).
Give each the scope, the rules above, an output file, and a short-reply limit.
The review must also work as a single pass by you alone.

## Report

Write `REPORT.md` with:
1. **Verdict first**: no change needed, small refactor, or larger change, in a
   few sentences.
2. **Architecture as found**, short, with the yardstick used (documented or
   inferred).
3. **Findings**, most important first: title, evidence (`file:line`, tested or
   read), why it matters against the principles, and the simplest fix.
4. **Special-case catalogue** with the four-way sort.
5. **Ordered plan** of small, separately reviewable steps. Each has benefit,
   risk and size. Prefer steps that do not change behaviour.
6. **Leave alone**: what is good, or not worth changing. A rewrite needs strong
   justification; say what would have to be true for one.
7. **Possible bugs or security problems found on the way**, separate and clear.
8. **Coverage and limits**: what was read, what was run, what was not looked at.

Finish by replying in chat with a short summary that leads with the verdict,
and the report path.
