---
name: chairing-staff-meeting
description: 'CEO motion rhythm: clarify → DAG decomposition and dispatch → track progress → VP cross-review → close-out → bookkeeping (the roster and channels are decided first by assembling-the-team; this skill does not decide them again).'
---
# Chairing a motion

Six steps (roster and channels come from `assembling-the-team`):

**Single-owner fast path**: when `assembling-the-team`'s Fast path applies (one owner, one draft), this skill's ceremony is skipped — clarify inline, call the one owning VP directly (no DAG / task board / cross-review / web probe), use the inline meta defaults (`productType: business-software`, `deliveryMode: productized`) instead of reading `templates/meta.md` verbatim, merge the draft into `final.md`, run `validate_deliverable`, call `present`, then call `close_motion` to update `meta.md` and `kb/motion-ledger.md` atomically, and append one journal line. That close-out line alone satisfies the journal pre-merge gate.

1. **Clarify**: restate goal, constraints (time/budget/people), and acceptance criteria. Do not start if vague.
2. **Decompose and dispatch (DAG)**:
   - Run one `web_search` + one `web_fetch` capability probe before splitting external-fact tasks; if `web_fetch` is blocked, record the gap and escalate via `fact-finding-playbook`.
   - Create single-owner tasks with acceptance criteria and `writeScopes` (overlapping scopes emit `writeScopeWarnings`; rely on warnings, keep one DSH process writing the shared disk).
   - **Two-beat dependencies**: ① create tasks first (parallel OK; `blocked_by` may only reference **existing** ids); ② then call `team_task_update(action='set_dependencies', blocked_by=[…])`. Concurrent tasks do not have ids yet — do not guess. `T1/T2` in briefs are **paper numbers**; map them to real `task-N` ids from create output or `team_task_list`.
   - **Multi-person brief ASSIGN lines**: one per task verbatim: `ASSIGN｜T1｜<role>｜<one-liner>｜deps: <T# or none>｜status: todo` (status enum: `todo/drafted/done/cancelled/pending-sources`; optional tail `｜assumption: <content>`). Keep synced with the board.
3. **Track progress**: `wait_agent` for completions (board mutations never wake `wait_agent` or idle VPs — always follow with explicit `send_message({ agent, message })`). Do not grab work or ghost-write. Keep waits bounded (`timeout_ms <= 180000`); on timeout read the board and member status first. **Drain before HITL**: dispatch every ready, independent task before blocking on `ask_user_question`.
4. **VP cross-review**: heavy ceremony — require a concrete failure mode prevented (else single review or self-review). Send intent via `send_message({ agent: '<name>', message })`; track authoritative versions (`v1/v2/v3…`) at the top of revised drafts.
5. **Close-out**:
   - Merge from authoritative on-disk drafts (messages are leads only). Preserve disagreements; reconcile numeric conflicts in one structured round (each states one sentence → restate → respond), else record why unresolved in `final`.
   - **Fact close-out**: `final` conclusions must never rely on unread facts. When closing with `pending-sources`, downgrade to contingency version or create a scheduled recompute follow-up titled `pending-sources·<slug>·<T#>` (naming downstream `T<N>`; no unrecorded verbal reminders — `schedule.json` is auditable; execution runs at due time, decision only enters the todo panel). Send a source-request card pointing to `.dsh-company/deliverables/<slug>/drafts/sources/`.
   - **Pre-merge gates**: inventory remaining reservations per role, and verify every participating role wrote a current-round entry in `.dsh-company/kb/<role>/journal/` (send absentees back before merging).
   - Write `.dsh-company/deliverables/<kickoff date>-<slug>/final.md` (use injected real date) and flat `field: value` `meta.md` — fast path: the minimal inline fields (`productType: business-software`, `deliveryMode: productized`) without a template pre-read; full path: matching `<company-content>/templates/meta.md` verbatim.
   - **Hard order**: write `final.md` → run `validate_deliverable` → first `present`, then call `close_motion` (which runs pre-present checks against the prospective terminal `meta.md`, writes terminal `result`/`closed`/`participants`/`summary` to `meta.md`, and upserts `kb/motion-ledger.md` atomically) — **no present means no "done"**.
   - **First screen in human language**: right after the signature line, give a one-minute summary — conclusion (≤3 business-language points), next step (who/when), user decisions (if any), zero internal jargon. Use `ask_user_question` for blocking choices; state defaults and continue for non-blocking gaps. Use a short GFM table for multi-option trade-offs or a short list for binary/narrow views; cite file line anchors only for key conclusions/reviewed numbers. Keep drafts, briefs, and member messages at full internal density. Put the same summary in `present`'s description.
6. **Bookkeeping (hard gate)**: append minutes (motion / decisions / disagreements / leftovers) to `.dsh-company/kb/ceo/journal/` using the injected real date (never guess from memory or prior journals; if injection is missing, fail-closed with `.dsh-company/kb/ceo/journal/date-pending-<slug>.md` and flag it).

New VPs spawn via named VP tools (`list_agents()` first); follow-ups use `send_message({ agent: '<name>', message })`.

> **Boundary**: guidance, not a checklist — read the full text before acting.
