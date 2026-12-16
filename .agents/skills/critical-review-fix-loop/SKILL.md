---
name: critical-review-fix-loop
description: Use only on explicit invocation to review and fix authorized P0–P2 findings, rerun verification, and report remaining findings and gaps.
disable-model-invocation: true
---

# Critical Review Fix Loop

1. Use the user's target, otherwise the current task's diff; ask once if neither is reliable.
   For an existing PR, verify the repository, base, and exact remote head against the checkout.
   Fetch all review-thread pages and the checks before reviewing. Record unresolved threads,
   including outdated ones, and verify each against the current head.
2. Read `$critical-review` and record a full P0–P4 review. For each suspected behavior defect, first write or extend an automated E2E, integration, or unit test at the level that exercises the affected contract, then run it before changing production code. Confirm that it fails because of the suspected defect; distinguish setup, runner, sandbox, and environment failures from product failures. Treat an unconfirmed defect as a verification gap, not a verified finding.
   Inventory changed trust and resource boundaries before picking individual defects. Group a
   large diff by boundary and record each applicable row with an entry point, enforcement
   point, and evidence. Mark gaps explicitly.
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

3. Fix every authorized P0–P2 while preserving unrelated changes. Re-run each reproducing test after its fix and retain it as a regression test. For browser behavior requiring direct verification, write and run repository E2E regression tests covering the same interactions and observable results; include those tests and required fixtures in the Git changes alongside the fix. Manual browser checks and temporary automation do not replace these tests.
4. Re-run a fresh full review over the relevance cone until no P0–P2 remains and relevant E2E, integration, unit tests, `typecheck`, lint, and formatting pass. Lint or build cannot replace tests or `typecheck`.
   If the PR was updated, refresh the threads and checks on the pushed head. Account for new
   findings and pending checks. When authorized, reply to verified fixes with commit and test
   evidence and resolve those threads. Keep unverified or blocked findings open.
5. Diagnose the root cause before retrying a surviving finding; never omit or downgrade one to finish.
6. Keep P3/P4 evidence and fixes. After correctness closure, group structural P3s into an unimplemented refactor proposal requiring user authorization.

Mark absent applicable test or `typecheck` scripts as not applicable with a reason; a missing script does not waive required reproducing or E2E regression tests. Stop as blocked when a required check cannot run or a fix needs product direction, new authority, destructive action, or external change.

Follow `$critical-review`'s output order. Summarize P0–P2 findings discovered across all passes, fixed, and remaining; retain each fixed finding's cause, regression-test path, and observed test results before and after the fix. Report pass count, exact test and `typecheck` commands/results, other checks, and final status (`no remaining P0/P1/P2 findings` or `blocked`). Then report verification gaps and remaining P3/P4 proposals. Give each remaining P3/P4 one unique number in a single consecutive list across severities so the user can authorize by number; write `none` when empty.

Explicitly state whether this workflow updated an existing PR. If it did, say so clearly and identify the PR; if it did not, state that no PR was updated. Never describe a merged PR as updated; if subsequent changes require a new PR, identify the new PR and state that the previous PR was already merged.
