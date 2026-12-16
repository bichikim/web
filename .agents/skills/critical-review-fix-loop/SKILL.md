---
name: critical-review-fix-loop
description: Use only on explicit invocation to review and fix authorized P0–P2 findings, rerun verification, and report remaining findings and gaps.
disable-model-invocation: true
---

# Critical Review Fix Loop

## Scope and threat model

Use the user's target, otherwise the current task's diff; ask once if neither is reliable.
Pin the repository and revision or diff. For an existing PR, verify the repository, base,
and exact remote head against the checkout. Fetch all review-thread pages and checks.
Record unresolved threads, including outdated ones, and assess them against this head.
When the user requests a review blind to prior findings, work from the pinned diff and
compare against the known findings only after the independent report is complete.

Read `$critical-review` for the P0–P4 criteria. Before discovery, write a threat model from
the applicable security policy and repository evidence. Name the protected assets and
availability requirements, actors and privileges, entry points, trust boundaries, and
the constraints that should hold at each boundary. Cite the code or configuration behind
each assumption. Mark external controls that still need confirmation. Update the model
with evidence as the review progresses.

## Discovery

Start a coverage record from every changed path. For each changed text file, record the
behavior or boundary reviewed, the specific check, and a supporting location or finding ID.
Read removed behavior at the base revision. Follow unchanged callers, consumers, and config
when they determine what that change can do. For a large diff, group by subsystem and use
a separate review artifact. Give each path a disposition of reviewed, excluded with a
reason, or unfinished with the remaining question. Reconcile counts against the original
inventory. A shared check may cover several files when each file's role is identified.

Use the threat model to look for broken or unproven constraints, including across helper
calls and between layers. For each candidate preserve the changed location, actual cause,
conditions, impact, code evidence, and the strongest counterevidence or remaining gap.
Complete the discovery pass before testing or editing candidates. For discovery-only
requests, return the static candidates and coverage with their verification state.

A list of files or a successful ordinary request is insufficient evidence for a boundary.
For each changed limit, record the current value or absence, the unit and aggregation
scope, and which work occurs before it is enforced. For each shared quota, identify
exactly who can spend it, which branch can skip it, and what else loses capacity.
Compare the effective contract at the producer and consumer using the values accepted
at both ends. When source establishes a mismatch, retain that concrete candidate even
if the impact still needs runtime verification. Reserve a gap for the specific unverified
claim rather than deferring the whole boundary.

| Review area                 | Trace and verify                                                                                                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Imported or decoded data    | Input → parser → allocation or expensive work → save → reopen. Check aggregate decoded size, per-item and total work, maximum depth, and per-frame cost independently.             |
| Authentication and delivery | Identify what proves identity before each shared quota is charged. Check whether anonymous traffic can deny service to verified users and what the provider ceiling protects.      |
| Metered providers           | Check ordinary calls, fallback, retries, and background branches. Compare request count with actual input/work size and identify when per-account and global capacity is reserved. |
| Persistence                 | Check what grows per account, what serializes concurrent writes, and what retry, reset, and retention do to saved data.                                                            |
| Cross-layer contracts       | Compare actual sender preparation, bridge serialization, handler validation, and response consumption at accepted limits and on incomplete responses.                              |
| Deployment                  | Follow workflow event/ref → checkout → project-controlled command → credential scope → deploy. Check which restriction is enforced outside the checked-out code.                   |

## Verification

Revisit every discovery candidate and record the observed result and disposition.
Check whether actual caller, configuration, and enforcement evidence support or refute the
claim. For a behavior defect, write or extend the smallest regression test that exercises
the production contract. Run it before changing production code and confirm it fails for
the stated reason. Use defensive checks and bounded test fixtures. Record environment
failures and unconfirmed impact as verification gaps with the missing evidence.

## Fix and re-review

Fix each verified, authorized P0–P2 while preserving unrelated changes. Re-run the
regression tests and retain them. Use repository E2E tests for browser behavior that
requires direct verification, including the necessary fixtures.

Re-run discovery and verification over the affected paths, including relevant E2E,
integration, unit tests, `typecheck`, lint, and formatting. Reconcile the changed-file
coverage and track new candidates. Investigate the root cause of a surviving failure before
retrying. Keep P3/P4 evidence and group structural P3 changes into a proposal for approval.

If the PR was updated, refresh threads and checks on the pushed head. Account for new
findings and pending checks. When authorized, reply to verified fixes with commit and test
evidence and resolve those threads. Keep unverified or blocked findings open.

Mark absent applicable test or `typecheck` scripts as not applicable with a reason; a missing script does not waive required reproducing or E2E regression tests. Stop as blocked when a required check cannot run or a fix needs product direction, new authority, destructive action, or external change.

Follow `$critical-review`'s output order. Summarize P0–P2 findings discovered across all passes, fixed, and remaining; retain each fixed finding's cause, regression-test path, and observed test results before and after the fix. Report pass count, exact test and `typecheck` commands/results, other checks, and final status (`no remaining P0/P1/P2 findings` or `blocked`). Then report verification gaps and remaining P3/P4 proposals. Give each remaining P3/P4 one unique number in a single consecutive list across severities so the user can authorize by number; write `none` when empty.

Explicitly state whether this workflow updated an existing PR. If it did, say so clearly and identify the PR; if it did not, state that no PR was updated. Never describe a merged PR as updated; if subsequent changes require a new PR, identify the new PR and state that the previous PR was already merged.
