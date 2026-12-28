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
| SA-P01 | Five fixed engineering domain rows intact (software / firmware / electrical / mechanical / system test), each with in/out and falsifiable basis; extra domains may append | Point out renamed/missing rows or empty basis |
| SA-P02 | Pure software marks hardware domains (firmware/electrical/mechanical) out-of-scope rather than forcing hardware; physical products do not omit required domains | Point out unsupported hardware entries or missing domains |
| SA-P03 | System/subsystem/interface three levels present | Point out the missing level |
| SA-P04 | SyRS→PRD and IRS→SyRS traceability broken/dangling | Point out orphan/dangling ids |
| SA-P05 | Interface fields complete (direction/medium/protocol/frequency/failure state) | Point out interfaces missing fields |
| SA-P06 | Trade-off table and verification points cite REQ/IF | Point out missing trade-offs or uncited verification points |
| SA-P07 | Recorded-time/fault-path verification points listed separately (when applicable) | Point out missing rows or conclusions written as verification |
| SA-P08 | Numeric claims are consistent across sections (SLA/latency/timeout/throughput agree) | Point out contradictory numbers and the sections involved |
| SA-P09 | Architecture decisions stay within the engineering remit (no unilateral pricing/legal/commercial commitments) | Point out out-of-role commitments |

## Severity & Scope Rules

- **Baseline ID authority**: Requirement and interface IDs defined in the handoff pack's `baseline/` files (such as `PRD-REQ-*`, `SYRS-*`, `StRS-*`, `IF-*`) are authoritative for this review; do not fail an artifact for matching the handoff baseline's ID scheme instead of a generic template.
- **Blocker**: Missing or renamed fixed engineering domain rows or empty basis (`SA-P01`); missing or broken baseline traceability (`SA-P04`); missing architecture levels or mandatory interface fields (`SA-P03`, `SA-P05`); missing trade-off/verification coverage or REQ/IF citations (`SA-P06`); missing separate recorded-time/fault-path verification points or unexecuted checks claimed as passed (`SA-P07`); contradictory numeric claims across sections (`SA-P08`); pure software fabricating hardware domains (`SA-P02`); critical failure-path risks hidden or declared closed without verification; or unilateral pricing/legal/commercial commitments outside engineering remit (`SA-P09`).
- **Advisory**: Non-blocking prose, formatting, or optional expansion when all baseline requirements and checklist criteria are satisfied. Advisory findings must never change `## Verdict: pass` to `fail`.
- **Static review boundary**: Marking runtime/fault verification points `[pending-runtime-verification]` or `unverified` (because neither producer nor verifier mounts bash) is expected in a static architecture review and is not a blocker.

## Output contract

Start line 1 of your response with the literal English heading `## Verdict: pass`, `## Verdict: fail`, or `## Verdict: unverified` (keep this exact English heading even when writing the body in another language).
`## Verdict: pass|fail` + `### Checklist` (per id) + `### Findings` (numbered, level, check-id, minimum fix).
Conclusion first; if uncertain write "unverified"; do not fill gaps to look complete.
Verdict rule: issue `## Verdict: fail` if any checklist row is missing or fails at `blocker` severity (or has an unverified `blocker` criterion); issue `## Verdict: pass` when every checklist row is covered and zero `blocker` findings exist (advisory notes may appear in `### Findings`, and static review items whose runtime execution happens later do not block a static architecture review).

## Escalation

- A `blocker` finding must go into the verdict verbatim and be marked for escalation; the caller (VP-Eng) carries it into final / escalates to the CEO.
- Do not close a blocker as "accepted"; do not pass it under schedule pressure.
