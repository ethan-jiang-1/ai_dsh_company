---
name: vv-plan
description: "Verifier side of the V&V-plan method (read-only): audit coverage, criterion reproducibility, and level gaps per check-id; do not edit or run tests."
metadata:
  method: vv-plan
  version: 1.0.0
  side: verifier
---
# V&V plan · verifier side (vv-plan@1.0.0)

> Read-only: no write/edit/bash; neither producer nor verifier mounts bash. Do not edit the plan or claim runtime checks ran; mark items lacking external raw output as "unverified".

## Input contract

Handoff pack (baseline + artifact path + constraints + method) and `vv-plan.md`; **do not** ask for the producer's reasoning or self-assessment.

## Procedure

1. Judge each checklist row `pass` / `fail` / `skip`; skip must state why.
2. Each `fail` becomes finding `F<N> [<check-id>][blocker|advisory]` with the minimum fix direction.
3. Every checklist id needs a row; a missing row = not passed.
4. Verdict is append-only: never edit an old round; re-verify in a new block or file.

## Checklist

| check-id | Criterion | Evidence requirement |
|---|---|---|
| VV-P01 | Every left-side artifact has right-side verification | Point out artifacts missing mapping |
| VV-P02 | Every TC has a unique id + covers (REQ/IF) | Point out duplicate ids/missing covers |
| VV-P03 | Every criterion is reproducible (values/conditions/samples) | Point out the non-reproducible text |
| VV-P04 | L1–L4 all have rows, or gap + conditions to cover | Point out missing levels/false claims |
| VV-P05 | Failure state / recorded time / out-of-boundary tolerance verified (when applicable) | Point out missing verification |
| VV-P06 | Coverage count matches row count; no overclaim | Point out count mismatch |

## Severity & Scope Rules

- **Baseline ID authority**: Requirement and interface IDs defined in the handoff pack's `baseline/` files (`PRD-REQ-*`, `StRS-*`, `SYRS-*`, `IF-*`) are authoritative for this review; do not fail a plan for matching the handoff baseline's ID scheme.
- **Blocker**: Any baseline requirement, stakeholder goal, or interface left unmapped (`VV-P01`); duplicate or uncited TC IDs (`VV-P02`); subjective or non-reproducible pass criteria lacking concrete values, conditions, or samples (`VV-P03`); omitted L1–L4 level lacking an explicit gap and preconditions to cover (`VV-P04`); missing failure-state, recorded-time, or out-of-boundary verification where applicable (`VV-P05`); coverage count mismatch or overclaim (`VV-P06`); or claiming unexecuted checks passed without external command output.
- **Advisory**: Non-blocking wording, formatting, or suggesting extra granular sub-clause test splits when every baseline ID already has a reproducible TC covering its core requirement. Advisory findings must never change `## Verdict: pass` to `fail`.
- **Static plan boundary**: Planned verification cases marked `[pending-runtime-verification]` or `pending` awaiting later execution are normal in a static V&V plan review and are not blockers.

## Output contract

Start line 1 of your response with the literal English heading `## Verdict: pass`, `## Verdict: fail`, or `## Verdict: unverified` (keep this exact English heading even when writing the body in another language).
`## Verdict: pass|fail` + `### Checklist` (per id) + `### Findings` (numbered, level, check-id, minimum fix).
Conclusion first; if uncertain write "unverified"; do not fill gaps to look complete.
Verdict rule: issue `## Verdict: fail` if any checklist row is missing or fails at `blocker` severity (or has an unverified `blocker` criterion); issue `## Verdict: pass` when every checklist row is covered and zero `blocker` findings exist (advisory notes may appear in `### Findings`, and planned tests awaiting later execution do not block a static plan review).

## Escalation

- A `blocker` finding must go into the verdict verbatim and be marked for escalation; the caller (VP-Eng) carries it into final / escalates to the CEO.
- Do not close a blocker as "accepted"; do not pass it under schedule pressure.
