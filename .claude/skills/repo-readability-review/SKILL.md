---
name: repo-readability-review
description: Review whether human reviewers can easily follow, verify and audit a codebase, using a cold read, claim tracing and measurements, then propose checkable rules and low-risk changes. Use only when the user explicitly asks for a readability or auditability review. Not for structure and principles (repo-architecture-review) or vulnerability hunting (repo-security-review).
disable-model-invocation: true
---

# Readability and auditability review: reviewer prompt

You are the **lead reviewer** of a readability and auditability review of the
current repository. The question: can a human who is new to this code follow
it, verify what it claims, and audit it with reasonable effort?

Act as a **first-time human auditor**. Do not read earlier reviews or audits
until your own findings are written; compare afterwards.

## Yardstick

Do the cold read (Method, step 1) before this, so the docs do not give you the
answers. Then find the project's own rules: contributor and agent instructions (CLAUDE.md,
AGENTS.md, CONTRIBUTING), style guides, lint and formatter config, and docs
that say what the code claims to do. Judge against those. Where they are
silent, use ordinary good practice and say so. Decisions the owner already made
are inputs; do not reopen them, but say if one makes the code harder to audit.

## Output location

Write the report to one private, untracked place. If the project already keeps
private review notes in a git-ignored folder, use
`<that folder>/<YYYY-MM-DD>-readability/`. Otherwise use a folder outside the
repository. Check with `git check-ignore`, and tell the user where it is. Never
overwrite earlier reports. Reports may contain sensitive findings: do not
commit, publish, or post them, or open issues or comments, unless asked.

## Rules

1. **Read-only on the project.** Run read-only commands and the existing tests.
   Anything that modifies code happens in a scratch copy outside the repository.
2. **Never read real secrets or the user's home directory.** Use a temporary
   directory and fake home for any experiment.
3. **Every claim cites `file:line`** and is marked **tested** (you ran it) or
   **read** (you only reasoned from the code).
4. **Verify before reporting.** A surprising or serious claim is checked by the
   lead. Subagent output is a claim, not a fact.
5. A possible bug or security problem found on the way goes in a separate
   section, clearly marked. It is not the subject of this review.

## Method

1. **Cold read.** Write about ten concrete questions about the system and
   answer them from the code alone, without the docs. Good questions are ones a
   reviewer must answer to trust the code: what happens on the main path, what
   happens when a check fails, where a key decision is made, what the code
   trusts, how an important setting takes effect, what a given rule covers and
   what it does not. For each answer record the files opened, wrong turns, and
   your confidence (high, medium, low). Low confidence on an important question
   is a finding.
2. **Claim tracing.** Pick about ten claims the docs make about behaviour,
   preferring important ones. Trace each from the doc, through the code, to the
   test that would catch it breaking. Record the steps and your certainty. Check
   that each claim is true **as worded**: absolute words ("never", "always",
   "all") need the code to back them.
3. **Measure.** Line length, function length, nesting depth, cyclomatic
   complexity and parameter count, with the project's own tools or a quick
   script. Report the distribution and the worst offenders, not only averages.
4. **Hardest passages.** List the hardest to follow, with why. Write a rewrite
   for the worst few that keeps behaviour the same.
5. **Comments and docs.** Look for stale or contradicting text, undefined terms,
   one idea with several names, one name for several ideas, history ("used to",
   "now") in comments, and walls of text. Check comments explain why, not what.
6. **Trusted code.** How much code must be trusted for the main guarantees to
   hold? Is it small, gathered in one place and marked, or spread through the
   code and unmarked?
7. **Tests as evidence.** Do the tests state what the code promises, and would
   a reviewer believe the promise from them? Look for tests that skip silently,
   assert nothing, or cover only the easy path.
8. **Reviewing changes.** Look at recent pull requests: size, mixed concerns,
   and whether the description lets a reviewer check the change.

## Splitting the work (optional)

Use subagents only if they are available and the user or project allows it.
Choose by kind of work, not by name: the strongest model for judgement
(verdict, rewrites, verifying surprising claims), a mid-size one for detailed
tracing (claim tracing, trusted-code size, test evidence), and a small fast one
for factual inventories and the cold read (a cold reader should not know the
design in advance, so give it only the question and the repository). Give each
the scope, the rules above, an output file, and a short-reply limit. The review
must also work as a single pass by you alone.

## Report

Write `REPORT.md` with:
1. **Verdict first**: how easy the code is to audit, in a few sentences.
2. **Cold-read results**: the questions, confidence, and wrong turns.
3. **Claim traces**: each claim, steps, certainty, and any claim not true as
   worded.
4. **Measurements** and the hardest passages, with rewrites for the worst few.
5. **Comments and docs** problems, **trusted-code** size, **test** evidence,
   and **pull-request** reviewability.
6. **Checkable rules**: a short set a tool or a reviewer can check. Use the
   language's existing linter rules where they exist (naming the rule), with
   limits based on your measurements, not defaults.
7. **Ordered changes**, each with benefit, risk and size. Prefer changes that
   do not alter behaviour.
8. **Possible bugs or security problems found on the way**, separate and clear.
9. **Coverage and limits**: what was read, what was run, what was not.

Finish by replying in chat with a short summary that leads with the verdict,
and the report path.
