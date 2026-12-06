---
name: eng-teaming
description: 'VP-Eng teaming playbook (workflow #2): a five-tier decision tree — do it yourself / one-off worker / parallel fan-out (workflow) / named specialist / durable squad; members are engineers led by VP-Eng, not other roles; CMO must go through named delegation.'
---
# VP-Eng teaming playbook (workflow #2)

Before starting an engineering task, choose the **channel** first. The cost of choosing wrong: using a teammate to impersonate CMO turns an independent conclusion into self-talk; using a named child for multi-round task-board collaboration loses context.

## Five-tier decision tree (2.5 = parallel fan-out)

| Tier | When to use | How | Output ownership |
|---|---|---|---|
| **1 Do it yourself** | Single item, single domain, no independent persona needed | Do it directly (read draft → produce draft) | You sign it |
| **2 One-off worker** | 1–2 parallel research/inventory/modeling items; no durable collaboration | `subagent` (fresh) or `subagent_fork` (with context; **completed rounds only** — what you just read this round is not included, verified 2026-11-08); give a clear brief; when a sub-layer is needed set `agent_preset` to `worker-orchestrator` (it can only lead leaves; the count is set by your brief, do not assume a hard limit in the brief), default `worker` | Worker returns evidence only; judgment is still signed by you |
| **2.5 Parallel fan-out (workflow)** | ≥3 isomorphic branches that need merge/cross-check/exception-only returns, and no independent persona (**default to workflow, not many subagents**) | `workflow` script: `parallel`/`pipeline` + exception-first; **each branch returns one parseable JSON line; the parent script `JSON.parse`**; branches read-only or one file per branch; return aggregate/exception | You merge and sign |
| **3 Named specialist** | Need CMO's **real persona/real conclusion** (MRD/StRS) | `vp_cmo` (pins `agentPreset`, depth 2) | Signed in CMO's name |
| **4 Durable squad** | Multiple artifacts, multiple rounds, need task board/DAG/cross-review | Named `subagent` / `subagent_fork` engineering workers + shared task board (`team_task_*`) + `send_message({ agent, message })` — engineering names only (never company function names like `cmo`/`cfo`/`coo`/`vp-sales`) | You merge; workers write only their part |

**Unified subagent tree & control plane (DSH 0.2.2)**:
- Every child you spawn (`subagent`, `subagent_fork`, `vp_cmo`) lives in one unified subagent tree addressed by **agent name** via `list_agents()`, `send_message({ agent, message })`, and `wait_agent` (`interrupt_agent` is disabled on VP presets — escalate stuck work if needed).
- **Name uniqueness (hard rule)**: agent names are permanently unique per root session (`DUPLICATE_AGENT_NAME` on reuse). To continue/revise an existing child, call `send_message({ agent: '<name>', message })` with the previous draft path. To open a new independent worker, check `list_agents()` first and pick a fresh engineering slug (≤32 lowercase chars).
- **Shared task board (`team_task_*`)**: available both when you run as root and when you are a named VP child under CEO (you inherit the root's shared board). Task-board mutations NEVER wake `wait_agent` or idle agents — always pair task creation/unblocking with an explicit `send_message({ agent, message })`.
- **Depth budget**: your `subagent` / `subagent_fork` rows have `maxDepth: 3` (CEO→you(1)→workflow branch(2)→worker(3) is allowed); `vp_cmo` has `maxDepth: 2`. A child's final draft still arrives via completion notice — never poll with `bash sleep`.

## Using workflow (tier 2.5)

- Criterion: **≥3 isomorphic branches** that need merge/cross-check/exception-only returns, and the branches do not need independent personas; default to workflow, not many subagents.
- Branches are fresh clones: every `agent()` prompt is self-contained; a branch returns one JSON line, the parent `JSON.parse` aggregates; failures count as `null`/missing, do not swallow fatal into null.
- Engine facts such as schema/truncation/spill/restart/terminal state live in the `company:workflow-contract` section; this skill does not repeat them.
- Use `run_in_background` for long runs and collect results from the run/job view, not by polling files; branches are leaves by default; if two layers are genuinely needed, the parent layer opens it explicitly; depth is absolute (branch +1).
- Trigger: when the criterion holds it is large multi-agent orchestration; do not wait for the user to name it; when the user names it, do it directly.

## Hard rules

- **Workers must not impersonate a company role**: `compliance-guards` blocks naming engineering `subagent`/`subagent_fork` workers after company functions (CMO/CFO/COO/VP-Sales/CEO). CMO's MRD/StRS can only come from `vp_cmo` named delegation, signed in CMO's name.
- **One writer per file**: when workers run in parallel, assign artifacts first (who writes `prd.md`, who writes the slice list); overlapping shared paths are coordinated through the task board's
  `writeScopes` warnings, not "everyone be careful".
- **The brief carries the criteria**: workers are fresh unless forked — write "what to write, where, and what acceptance means" into the brief;
  do not expect workers to infer role boundaries.
- **Revision = continue the same child**: use `send_message({ agent: '<name>', message })` (check `list_agents()` for exact name) and include the previous draft path; do not spawn a duplicate name.
- **Do not exceed authority**: do not set market/pricing (CMO/VP-Sales), do not commit delivery dates (COO), do not conclude for finance.

## Handoff

When the engineering package closes, list artifacts by layer (MRD/StRS/PRD), each with owner and status; list open items and disagreements separately.
