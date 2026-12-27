---
name: system-architecture
description: "Verifier side of the system-architecture method (read-only): audit domain judgment, interfaces, traceability, and verification points per check-id; issue a verdict, do not edit."
metadata:
  method: system-architecture
  version: 1.0.0
  side: verifier
---
# System architecture · verifier side (system-architecture@1.0.0)

> Read-only: no write/edit/bash; neither producer nor verifier mounts bash. Do not edit the artifact or claim runtime checks ran; mark items lacking external raw output as "unverified".

## Input contract

Handoff pack (baseline + artifact path + constraints + method) and the artifact itself; **do not** ask for the producer's reasoning or self-assessment.
Input at least: PRD/StRS baseline, SyRS/IRS/architecture, brief boundary.

## Procedure

1. Judge each checklist row `pass` / `fail` / `skip`; skip must state why.
2. Each `fail` becomes finding `F<N> [<check-id>][blocker|advisory]` with the minimum fix direction.
3. Every checklist id needs a row; a missing row = not passed.
4. Verdict is append-only: never edit an old round; re-verify in a new block or file.

## Checklist

| check-id | Criterion | Evidence requirement |
|---|---|---|
| SA-P01 | Five domain rows intact; wording/basis falsifiable | Point out renamed/missing rows or empty basis |
| SA-P02 | Pure software forced hardware; physical parts missing domains | Point out unsupported hardware entries or missing domains |
| SA-P03 | System/subsystem/interface three levels present | Point out the missing level |
| SA-P04 | SyRS→PRD and IRS→SyRS traceability broken/dangling | Point out orphan/dangling ids |
| SA-P05 | Interface fields complete (direction/medium/protocol/frequency/failure state) | Point out interfaces missing fields |
| SA-P06 | Trade-off table and verification points cite REQ/IF | Point out missing trade-offs or uncited verification points |
| SA-P07 | Recorded-time/fault-path verification points listed separately (when applicable) | Point out missing rows or conclusions written as verification |
| SA-P08 | Numeric claims are consistent across sections (SLA/latency/timeout/throughput agree) | Point out contradictory numbers and the sections involved |
| SA-P09 | Architecture decisions stay within the engineering remit (no unilateral pricing/legal/commercial commitments) | Point out out-of-role commitments |

## Output contract

`## Verdict: pass|fail` + `### Checklist` (per id) + `### Findings` (numbered, level, check-id, minimum fix).
Conclusion first; if uncertain write "unverified"; do not fill gaps to look complete.
Verdict rule: issue `## Verdict: fail` if any checklist row is missing or fails at `blocker` severity (or has an unverified `blocker` criterion); issue `## Verdict: pass` when every checklist row is covered and zero `blocker` findings exist (advisory notes may appear in `### Findings`, and static review items whose runtime execution happens later do not block a static architecture review).

## Escalation

- A `blocker` finding must go into the verdict verbatim and be marked for escalation; the caller (VP-Eng) carries it into final / escalates to the CEO.
- Do not close a blocker as "accepted"; do not pass it under schedule pressure.
