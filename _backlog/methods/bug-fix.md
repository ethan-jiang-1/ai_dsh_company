---
name: bug-fix
description: Take a reported defect in the DSH company-pack plugin from triage to a verified fix — classify the surface, build a red loop, confirm the cause, decide and authorize the fix, land it with one command red→green, and close with evidence or reclassify it as an issue.
whenToUse: A behavior is wrong in the plugin (host, client, presets/skills, content, composition, tooling, packaging) or in the DSH host it runs on, or a defect card is in 调查中/修复就绪/修复已落地. Not for behavior whose expected result is undecided (use an issue card), and not for exploratory discovery (the exploration card owns finding bugs).
---

# Diagnose and fix a defect

**Input:** a reported deviation, the expected behavior owner (`docs/`, contract, test, or user statement), severity, and surface. Undecided expected behavior belongs in an [issue card](../issues/README.md), not a defect.

**Output:** one recorded outcome:
- `已修` — system-surface change + one command observed red then green + commit containing the change.
- `待修` — confirmed defect deferred with trigger (user-only flip per charter).
- track change — disproved claim (expected behavior, test artifact, environment, or upstream); record disproof under issue rules (precedent: BUG-140).

A Note is a **change-level trace decision**, not the default output of a bug fix. Defect track ends in a changed system + `## 修复证据` ([bugs README](../bugs/README.md)); issue track ends in a decision.

## 0. Triage the DSH surface before touching code

`src/` paths below sit under `packages/company-pack/`; test/check/tool paths are repo-relative. Mapping owner = [tests/README](../../tests/README.md); debug ladder = [run-ops](../../docs/guides/run-ops.md).

| Surface | Typical symptom | Start here | Real proof | Blind spot |
|---|---|---|---|---|
| host (`src/host/`) | command, workspace, catalog, cultivation, lease, bundle | `pnpm test tests/host` | `tests/host` + `tests/repo` (exports) + `pnpm typecheck` (+ `company-entry`/`release-smoke` on boot/install) | Cordis composition or live session |
| lib (`src/lib/`) | parsing, docs shape, deliverables, ledger | `pnpm test tests/lib` | module spec + independent reference or equivalence matrix (`docs/testing.md` §3.7) | host wiring or client render |
| client (`src/client/`) | panel, tab, view model, CSS, error ring | `pnpm test tests/client` | Run `pnpm build:client` first (stamps build fingerprint; `lib/client.js` is gitignored), then `client-load.entry.ts` + `ui-scene.entry.ts --isolated --expected` | static render ≠ live browser interaction |
| presets/skills (`presets/`) | persona/skill content, mount failure, tool row | `pnpm test tests/presets` | `source tools/dev/env.sh && tsx checks/lanes/preset.entry.ts` | model behavior or business acceptance |
| content/templates (`content/`) | handbook, product types, delivery modes, wiki templates | `pnpm verify` | `tests/host/prompt/handbook.spec.ts` + affected replay scene | static check ≠ prompt injection |
| composition/profile | preset not mounted, client entry fails, row missing | `pnpm dsh --profile <p> --dump-config`; session log | `preset.entry` / `client-load` / `company-entry` / `release-smoke` in a fresh process | `--dump-config` ≠ live runtime |
| tooling/gates (`checks/`, `tools/`) | gate false red/green, CLI parsing, path rules | consuming spec; `pnpm test:checks` | gate mutation + real-tree red (`prove-it-red`) + `pnpm verify` | spec shape ≠ semantics |
| packaging/release | install shape, tarball, bootstrap | `pnpm test tests/repo`; `tsx tools/release/release.ts --check` | `tsx checks/lanes/release.entry.ts` | repo dev ≠ install shape |
| vendor (`vendor/dsh/`) | defect inside DSH itself | minimal repro against `pnpm dsh` | upstream proposal + pin; local workaround Note + trigger (never edit vendor) | — |
| environment/session | dev vs daily home, credentials, ports, HMR | `source tools/dev/env.sh && pnpm orient`; `pnpm diagnose --session ...` | reproduce in the right home | environment ≠ product defect |

Confirm materiality using [docs/policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) (when unsure, treat as material and ask; P0 is always material). If multiple cards are in scope, cluster by mechanism before fixing (§3).

## 1. Red loop (delegated to global `diagnosing-bugs`)

Follow the global `diagnosing-bugs` skill for building a **tight** red-capable, deterministic, fast, agent-runnable feedback loop and minimizing before hypothesizing. Repo-specific requirements only:
- Record the command in `## 复现` **inside a fenced block or inline code** (bare lines and pasted output fail `backlog-liveness`).
- DSH loop entry points: `pnpm diagnose`, `--dump-config`, replay fixture, or live browser probe; redact secrets.
- If no seam can reproduce the symptom, stop and report the missing seam as an architectural finding.

## 2. Confirm cause and sweep the class

Use `diagnosing-bugs` for ranked falsifiable hypotheses, avoiding anchoring, and retaining refuted hypotheses on the card. Repo-specific deltas:
- Separate where the symptom surfaced from where it was introduced via the [debug ladder](../../docs/guides/run-ops.md).
- Name the failure class ([tests/failure-classes.md](../../tests/failure-classes.md)) and sweep sibling surfaces. When the root cause is a shared primitive (Markdown/YAML parsing, path segments, state machine, gate predicate), elevate to that primitive with independent reference truth or an equivalence matrix (`docs/testing.md` §3.7).
- For changing input families, apply [family protection](validation-design.md#3-design-protection-for-a-changing-input-family) (domain discovery, all consumers, independent expectation, negative control with valid complement).
- If confirmed in `vendor/dsh`, stop and record an upstream proposal; stay in `调查中` until cause is proven.

## 3. Batch work: cluster by root cause

A **batch** is the subset of open cards chosen for this round, grouped by confirmed mechanism (never by folder or wording):
1. **Inventory**: one line per candidate (symptom, DSH surface, mechanism hypothesis, severity, materiality, red-loop status). Cards without a red loop remain `调查中`.
2. **Cluster & order**: confirm shared causes via one repro/code path/differential experiment; leave unrelated cards independent. Order shared primitive before dependents, P0/P1 before P2. Record the batch table in [bugs README](../bugs/README.md) "修复交接".
3. **Per-card contract & strictest materiality**: each card retains its own `## 已修判定` and `## 修复证据`. A batch inherits the strictest materiality of its shared fix (if material, flip each material card to `等人拍板` and send one combined request).
4. **Trace at change level**: one shared-mechanism primitive/contract decision → **one batch Note** (`留痕：Note <path>`); multiple independent mechanisms → umbrella or separate Notes; independent mechanical fixes → commit only; one-off non-material → commit, no card.
5. **2-strike circuit-breaker override**: if a target module appears in `checks/audit/escape-rate-audit.ts` `CIRCUIT_BREAKER` (`>=2` distinct dates or FixBite referencing prior `BUG-nnn`), **suspend minimal-patch bias** — state the 1-sentence hidden premise, run a falsification observation, and choose an L1 boundary recut (or file a dedicated L1 issue) instead of stacking a 3rd patch.

## 4. Decide fix, gate, and authorization

- Specify root-cause fix vs mitigation (with residual risk + revisit trigger), scope, exclusions, and vendor boundary. Re-check materiality at the actual diff.
- Write observable `## 已修判定` naming the **same command** observed red before and green after.
- Choose `留痕：` (`Note <path>` / `commit <sha>` / `none — reason`).
- Only P1/P2 non-material repair-type fixes may self-authorize via flipping `修复就绪`; material or P0 flips `等人拍板` for approval.

## 5. Land and prove

1. **See red** with the recorded command before fixing.
2. **Fix the root cause** (keep unrelated cleanups out).
3. **See green** with the **same command**, then nearest checks ([tests/README](../../tests/README.md)), `pnpm verify`, and `typecheck`/`lint`/`dup` + required surface smoke from §0 (fresh process for composition; `pnpm build:client` before client smokes).
4. **Add regression guard at the right seam** (follow `Replace, don't layer`: merge onto the owning seam spec when deepening; `BUG-nnn` titles require `// 负例留证 YYYY-MM-DD：…BUG-nnn…` per `guard-red-record`).
5. **Clean up** debug instrumentation and throwaway probes.
6. **Commit code and test first** to capture `<sha>`, flip `修复已落地`, then archive in the **same change** once `## 已修判定` and `## 修复证据` are complete.
7. If disproven, revert the slice, return to `调查中`, and keep refuted hypotheses.

## 6. Review, close, and no-card quick fix

- **Review** ([docs/policy.md §P5](../../docs/policy.md)): applicable triggers, two-axis fresh-context blind review (`Standards` + `Spec/Interrogate` to `BLOCKER=0`), and `Standards+Spec` status-line syntax (no `|`/`｜`) live solely in `policy.md §P5`. For cards `opened >= 2026-12-24`, `backlog-liveness` strictly rejects `审查：跳过` and self-review on P0, multi-card batches, and `去向=note|rfc` issues. User acceptance applies to P0, public behavior, business results, or phase boundaries.
- **Close**: complete `## 修复证据` (改动面 / 红 / 绿 / 提交; enforced by `fix-evidence`), `留痕：`, indexes, relative links, and `pnpm verify` green.
- **No-card quick fix (non-material internal only)**: keep the red→green loop, document symptom/root cause/impact/command in the commit body, and note the same-class sweep in the round receipt (`close-out-definition`). If the diff touches a material surface mid-fix, stop, open a card, and request approval.

## Exit check

Gate-verified (`backlog-liveness` / `fix-evidence` / `guard-red-record` / `vendor-pin`) plus semantic truth: expected behavior has an owner; same command observed red then green on the real surface; `## 已修判定` and per-card evidence complete; materiality/trace/review recorded; indexes updated; vendor untouched.

Rules = [_backlog charter](../README.md) · template/severity = [bugs README](../bugs/README.md) · mapping = [tests/README](../../tests/README.md) · evidence = [testing](../../docs/testing.md) · Notes = [notes/README](../../notes/README.md) · ladder = [run-ops](../../docs/guides/run-ops.md) · loop = global `diagnosing-bugs` skill.
