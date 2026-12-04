---
name: issue-to-note
description: Prepare a confirmed issue conclusion and submit it to the user for a decision; on approval, land it as an RFC in notes/proposed or as an implemented Note. Record the typed destination and close the issue when backlog conditions are met.
whenToUse: A confirmed issue conclusion needs a downstream decision. The user decides authorization; the notes owner applies notes/README to decide whether a Note is warranted. This method prepares the request, records the landing, and closes the issue under the backlog rules. It does not grant implementation authority.
---

# Request downstream handling (RFC / Note)

**Input:** scoped issue at `待落地` (conclusion `做`, non-empty `## 验收标准`, `去向` chosen), confirmed by the user. For work to be done, include scope, alternatives and acceptance criteria. Resolve uncertain choices through [requirements confirmation](requirements-elicitation.md) before treating them as decisions.

**Output:** a submitted request with a typed destination, or an explicit gap preventing submission.

Backlog and notes are successive parts, but the handoff is not a single "notes inbox". The user is the queue: the request is presented to the user; the notes rules decide what form the result may take after the decision. Submission does not mean a Note exists, the request is approved, or downstream work is complete.

## 1. Prepare the materials

Use the [backlog closure criteria](../README.md). State the applicable conclusion:

- **Do it:** observable problem, intended result, scope and exclusions, chosen approach, actual alternatives and costs, and executable acceptance criteria. If completion cannot be judged, return to [acceptance design](validation-design.md).
- **Do it later:** reason, reconsideration condition and where it can be observed. The archived card owns the condition; `triggers.md` receives only the triggers the charter explicitly assigns to it (e.g., a defect card's `待修` deferral), not issue-track deferred items. If a decision Note exists, copy the condition there.
- **Do not do it:** reason and applicable scope.
- **An existing conclusion already answers it:** link the existing decision or current contract and explain which question it settles. If no further handling is needed, the card can close under the backlog rules without a request.

Separate confirmed facts from recommendations. A pending human choice keeps the dependent conclusion open; record the exact question and next step.

**Request type** (choose one; do not leave it implicit — write it as the typed value of `去向`, `> **结论/去向**：<value> — <destination>`):

- `rfc` — approved, not yet implemented; lands in `notes/proposed/`;
- `note` — the decision is delivered with the current change; lands in `notes/implemented/`;
- `implementation` — a small authorized change with no RFC/Note; record the commit or contract;
- `pending` — conclusion confirmed, downstream request left with the user; record `destination = user (YYYY-MM-DD)`;
- `none` — no downstream artifact is needed; the card closes with the existing conclusion and `destination = none`.
- `rejected` — a tempting wrong direction was explicitly rejected and its reasons still prevent a credible repeat; lands in `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` and MUST be linked from its live `docs/` contract (`notes-supersession` + `backlog-liveness` enforced).

**Destination** must be durable: a repository path (`notes/proposed/<class>/<file>`, `notes/implemented/<class>/<file>`, or `notes/rejected/<class>/<file>`), or `user (YYYY-MM-DD)` when the request is left with the user. "This reply" alone is not a destination unless the user decided in the same turn. At `待落地` the artifact does not exist yet: write the planned path as **inline code**, never a Markdown link (a link to a missing file turns `md-links` red). At close, switch it to a live relative Markdown link.

## 2. Submit the request

Keep the complete request on the issue. Present it in the current reply with the card link, confirmed conclusion, request type, and requested handling. If the user named a receiving session or destination, submit there within authorized scope. The receiver follows the [notes entry](../../notes/README.md); that README is a rules entry, not an inbox.

Record the submission date, recipient or destination, and requested handling on the card. This makes the handoff reconstructable without the conversation. Source links support the problem and reasoning; they do not replace those statements. Moving the card later must preserve the request.

**Three decisions, three owners:**

- **Authorization** — the user decides whether to do the work and its scope.
- **Downstream need** — the agent proposes the request type (`rfc`/`note`/`implementation`/`pending`/`none`/`rejected`), using the closure criteria and the request-type table; the user confirms when the choice is not obvious. The test is the request-type table: no downstream artifact → `none`; approved plan → `rfc`; same-turn delivery → `note`; small authorized change → `implementation`; user-held request → `pending`; negative knowledge worth keeping → `rejected`. Never leave a `do` conclusion with an **untyped** destination; `none` is a valid explicit value when no downstream artifact is needed.
- **Note necessity and form** — when the request type is `note`, the notes owner applies [notes/README §四](../../notes/README.md) ("real alternatives + lasting tradeoff") to decide whether a Note is warranted and its form; if no Note is warranted, the type falls back to `implementation` (the change is recorded by its commit/contract) or `none` (no artifact); when the type is `rfc`, the [proposed contract](../../notes/proposed/AGENTS.md) owns the form.

Do not describe the Note decision as "the receiver decides"; it is rule-bound, not discretionary.

**What may become a Note — three tests** ([backlog→note boundary](../../notes/implemented/process/2026-11-30-backlog-note-handoff-boundary.md))**.** `note` is not the default for material work; apply these before choosing it:

1. **Counterfactual** — delete it: would the next agent make a worse decision on the same surface?
2. **Single owner** — can it name one surface you can open now (code symbol / preset row / content section / gate / contract)?
3. **Re-litigation** — which specific, plausible mistake does it prevent?

All three pass → `note`. One fails → `implementation` (commit/contract) or `none`. The Note's `## 备选方案` must name the tempting wrong choice from test 3; if it cannot, test 3 is empty.

**Bug track — default is no Note.** A fix is a defect card + `## 修复证据` (surface / red / green / commit) + the commit. Write a Note only when the fix yields a **reusable rule**: a new guard/gate, an ownership boundary, a negative guarantee, durable/wire semantics, a security rule, or a reintroduction condition. The Note owns the rule, not the bug list; its title is the rule sentence, and the bug card is only an upstream link. A "batch of N fixes" is a work log, not a decision.

**Routing table (by artifact kind):**

| What you have | Home |
|---|---|
| one decision + losing alternatives + cost + one owner + one pin | `notes/implemented/<class>/`（[三边规则](../../notes/implemented/process/2026-11-30-notes-owner-anchored-edges.md)） |
| approved, not implemented | `notes/proposed/<class>/` |
| explicitly rejected tempting wrong direction + evidence + restart conditions | `notes/rejected/<class>/` + live `docs/` contract link（[rejected 门牌](../../notes/rejected/AGENTS.md)） |
| unconfirmed thinking | `_backlog/issues/` or `research/` |
| present-tense facts / contracts / usage | `docs/` or code |
| this round's evidence / commands / SHAs / coverage | commit / PR / `snapshots/receipts/` |
| prompt wording tweak / local UI | no Note; commit message |

**Four-exit negative-knowledge emission check (run before closing any issue):**

| Graduation | When deliberation ruled out a tempting mistake that future agents would likely re-propose | Required emission & sync |
|---|---|---|
| **`不做`** | Meets [notes/rejected/AGENTS.md](../../notes/rejected/AGENTS.md) bar (explicitly rejected + still credible/tempting) | **Emit** `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` (problem, proposal, evidence, alternatives, restart conditions), link it on `> **结论/去向**：rejected — [...]`, and link it from its live `docs/` contract in the same diff (`backlog-liveness` + `notes-supersession` enforced). |
| **`消化` / `以后做`** | Evidence/archaeology eliminated a tempting wrong direction (e.g., keep native behavior instead of inventing a subsystem) | **Do not bury in `none`**: if an active owner Note exists for the same decision, add it to that owner's `## 备选方案`; if it is an independent tempting route with no active owner, emit `notes/rejected/<class>/YYYY-MM-DD-<slug>.md`, hang it on its live `docs/` contract, and set `去向=rejected`. |
| **`做`（`implemented`/`proposed`）** | (a) Same-topic losing options; or (b) a standalone tempting rejection that will be re-proposed independently | (a) Record same-topic options in the main Note's `## 备选方案`; (b) standalone major rejections may emit a companion `notes/rejected/<class>/...` linked from the live `docs/` contract. |

**Three non-admission boundary anti-examples (do NOT put in `notes/rejected/`):** (1) **Shipped removal/disablement decisions** that change code/config with live `Owns`/`Pin` (e.g., `session-search-unmounted`, `no-shell-product-surface`) stay in `notes/implemented/`; (2) **same-topic alternatives already owned by an active `implemented/` Note** stay in its `## 备选方案`; (3) **overturned/obsolete proposals or disproved research prose** are deleted or archived in `_backlog/_archive/research/`.

**Landing after the decision:**

- conclusion confirmed, downstream request still with the user → `request: pending`; record `destination = user (YYYY-MM-DD)`; the card may close, but the user owns the pending request;
- approved and not yet implemented → the agent writes the RFC to `notes/proposed/` under the user's instruction, with `批准：` and `## 验收标准`;
- approved and delivered in the same turn → write the Note to `notes/implemented/`;
- conclusion not confirmed → keep the card active in `等人拍板`; do not close it as `已结`;
- tempting wrong direction explicitly rejected and worth guarding against → `去向=rejected`; write `notes/rejected/<class>/YYYY-MM-DD-<slug>.md`, link it on the card's `结论/去向` line, and link it from its live `docs/` contract in the same diff;
- no downstream artifact needed → `request: none`; record `destination = none`.

**Done:** the request is presented to the user or submitted to the designated receiver, and its type and destination are recorded. The card may close when the conclusion is confirmed; a pending downstream acceptance does not block closure. Waiting for downstream processing is separate from an unresolved backlog question. Submission grants no implementation authority.

## 3. Close the issue when its conditions are met

Apply the [backlog closure rules](../README.md): preserve the discussion, add the conclusion and request destination (or the existing conclusion that answers the issue), record the review on the status line (`审查：agent`, `审查：用户`, or `审查：跳过 — reason`), move the card into the appropriate archive, repair relative links, and update the active and archive lists. Research follows its [consumer-linked lifecycle](../research/README.md). A submitted request need not have produced a Note before the card closes.

**Close condition:** the conclusion is confirmed by the user, and the downstream request is recorded. The downstream acceptance is not a close condition. If the user's confirmation of the conclusion is still pending, keep the card active in `等人拍板`.

Existing cards that already carry implementation and pending acceptance stay active until their requirements resolve. Keep remaining evidence gaps and human decisions explicit; implementation alone is not acceptance. This exception creates no second implementation process.

**Finish:** another reader can tell what backlog concluded, why, where downstream handling was requested, whether the request was landed (RFC/Note/user) or is still with the user, and whether the card is closed or exactly what prevents closure. The receiving process owns all subsequent decisions about Notes and delivery.
