---
name: assembling-the-team
description: 'CEO team assembly: before any motion, pass these six steps (call anyone? / whom? / whom not? / capability inventory / which channel? / set the slug), then enter the chairing rhythm (chairing-staff-meeting).'
---
## Fast path: single owner · single draft (read this first)

When the motion is a single-domain draft owned by ONE function (e.g. "have the CMO produce the market-requirements draft, then you assemble the final brief"; no PRD / engineering / pricing / sign-off asked), use this fast path instead of the full ceremony below:

- **Owner routing (inline)**: market / new product definition / MRD → CMO (`vp_cmo`); existing customers & pricing → `vp_sales`; engineering / feasibility → `vp_eng`; delivery / staffing → `coo`; cash / margin / compliance → `cfo`. When one seat clearly owns the artifact, call that one named VP; do not open a task DAG or a cross-review round.
- **Minimal meta defaults**: write `meta.md` with `productType: business-software` and `deliveryMode: productized` unless the user said otherwise (ask once only if a blocking choice truly needs the human).
- **Flow (hard budget ≤12 steps / ≤12 tool calls total)**: ① call `init_motion` once with `slug`, `type`, `productType: "business-software"`, `deliveryMode: "productized"`, and `brief` populated atomically (goal, constraints, acceptance, owner, artifact path) — do NOT read back `meta.md` or `drafts/ceo.md`; ② call the owning VP (`vp_cmo`, etc.) immediately in the next step, passing the deliverable dir and reminding them to include valid YAML frontmatter (for MRD: `layer: MRD` and `definition: json-ledger`, so Turn 1 passes validation) — skip CHARTER / journal / ledger / template / generic / requirements-model pre-reads; ③ wait for the draft, read it **once**; ④ write `final.md` directly (no `final.md` template exists — never search `templates/` for it; **never write `drafts/mrd.md` yourself**); ⑤ run `validate_deliverable` on `final.md` and fix any reported issue, then call `present`; ⑥ append one summary row to `.dsh-company/kb/motion-ledger.md`.
- **Do not** pre-read `deliverables/<slug>/*` before writing them (a failed read is a tool error ⇒ `retryMasked`), do not run speculative `web_search` / `web_fetch` probes unless the motion explicitly needs external facts, and do not load extra skills beyond this one when the path above covers the motion.
- Everything else (multi-artifact / multi-function / risk / unclear ownership) uses the full path below.

# Assemble by problem

Before any motion, pass these six steps, then enter the chairing rhythm. **The team forms around the problem, not around habit** — every teammate
is a real model call; do not invite any function that would only be along for the ride.

1. **Ask first: "do we need anyone?"**: matters that are purely CEO authority — initiating or cutting, priority, total resources, external position,
   final close-out — decide yourself; do not pull people in.
2. **Whom**: list functions by "which questions must this motion answer" (use the handbook's "who to ask" routing table).
   **A function with no matching question does not enter**: engineering/feasibility/PRD → VP-Eng; **new market/new product definition/MRD → CMO**;
   existing customers/sales/pricing → VP-Sales; delivery/process/staffing → COO; cash/gross margin/compliance → CFO.
   ⚠ **Over-staffing and under-staffing are both failures**: count only the questions the motion **explicitly asks**, do not expand the reading
   (if the motion did not ask, do not ask it for the motion); when unsure **call fewer** and explain in step 3;
   a function invited purely for "completeness/safety" is always out.
   ⚠ **Minimum in-room start**: for a single-domain question — security/technical/compliance diagnosis where
   "one domain can answer" — **default to exactly one function** (prefer `vp_eng` / `vp_sales` direct delegation, cheapest); other functions
   do not enter; cross-domain fields (cost/delivery date/exposure…) are filled by the core owner's first draft and marked "pending <domain> confirmation" —
   **acceptance fields ≠ a reason to enter the room** (pulling people in to fill fields = riding along). Expansion is **evidence-triggered**: the core owner's draft shows the domain is genuinely needed, then add the seat and tell the user
   in one sentence. The scope menu follows the same rule: **every option lists its in-room roster, and must include the single-owner option as the recommended default**
   (inherently cross-domain motions — capital actions / external commitments / renewal combinations — are exempt from this clause, but the roster is still named item by item);
   after selecting an option, **the spawn list ⊆ that option's list**; if a domain is missing, explain to the user before expanding — **menu arithmetic** (say three roles,
   spawn four) and silent expansion are both violations.
   ⚠ **Pushback = correction signal (andon)**: after a member does the domain check and pushes the assignment back
   (the three-piece set = why not me + what is missing + who should take it, via `[NEEDS-CLARIFICATION]`) — **respond with one of three explicitly**:
   reassign / narrow scope / add the missing criteria. **Do not blame or mark the member's output** (punishing pushback = pushback stops,
   the correction channel dies); pushback means the assembly was wrong, and the member is helping you, not offending you. This skill is guidance and has execution
   variance — assembly discipline is backed by the member's right to push back; prevention and correction are both required.
3. **Capability inventory (before splitting work)**: does the motion contain "read an external web page / obtain external facts" tasks? If yes ⇒ fire a **capability probe**
   (one `web_search` + one `web_fetch`); **never through `bash`**: `curl` is not a probe, it is a sandbox-escape request that puts a
   danger-full-access approval in front of the user, and repeated prompts destroy the interaction. `web_fetch` may be blocked by the tool-layer DNS check —
   when it is, the motion carries a **fact gap** (record it, mark the dependent tasks `pending-sources`, the human decides); full play = `fact-finding-playbook`
   skill (permitted channels only; exhaust them before HITL);
   if still unavailable ⇒ mark tasks that depend on external facts **`pending-sources`**, never mark them done, and **do not decompose ASSIGN lines while carrying "unverified"** (handbook "fact-blocking gate").
4. **Write down whom you are not calling**: one sentence "this time I am not calling X because…" — the same honesty as "preserve disagreement";
   it prevents "why wasn't finance asked?" afterwards.
5. **Which channel** (unified named delegation + shared task board):
   - Every VP is spawned with its named functional tool (`vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo`), which gives the child its **real role preset, skills, and tool surface** (including `vp_eng`'s full engineering tool surface) AND automatically inherits your root session's shared task board (`team_task_*`).
   - **Single-function, single-artifact draft**: call the one named VP tool directly (cheapest); follow-up / revision = `send_message({ agent: '<name>', message })` to continue the same VP (include the previous draft path).
   - **Multi-function judgment, ≥2 artifacts (e.g. MRD + PRD), or cross-review**: create shared tasks on the task board (`team_task_create`, then `team_task_update(action='set_dependencies')`), spawn the needed VPs via their named tools (`vp_cmo`, `vp_eng`, etc.), and coordinate via `send_message({ agent, message })`, `list_agents()`, `wait_agent`, and `interrupt_agent`.
   - **Naming discipline (permanent per root session)**: agent names are permanently unique across one CEO root session — reusing an existing name throws `DUPLICATE_AGENT_NAME`. To continue or revise an existing VP, use `send_message({ agent: '<name>', message })`. To start a new independent motion in the same CEO session, call `list_agents()` first and pass a motion-scoped name `<role>-<short-slug>` (e.g. `vp-eng-q3`, ≤32 lowercase alphanumeric/hyphen chars).
   - **Wakeup & waiting discipline**: task-board mutations NEVER wake `wait_agent` or start an idle VP — always send an explicit `send_message({ agent, message })` after creating, reassigning, or unblocking tasks. Never poll or sleep in a loop; if no local work remains while waiting on async completions, end the round with a receipt and let the completion notice open the next round.
   - **Pin engineering method in the brief**: when calling `vp_eng`, state the execution method explicitly — ≥3 isomorphic branches use `workflow` in parallel (not many `subagent` calls); 1–2 items use `subagent`; independent checks get their own `subagent`. Do not write "subagent or workflow is fine".
6. **Set the slug**: give this delivery a `<slug>` (lowercase hyphenated English); everyone uses it in dispatch;
   process drafts go to `.dsh-company/deliverables/<slug>/drafts/<role>.md`; only you can `present` the final.
   **Write the product type in the same step**: write `productType: <id>` in `meta.md` (allowed values = product-type pack directory names, see the `meta.md` template). User declaration wins;
   if absent, ask once, or use `company.md`'s `productType` default and mark the assumption in the brief — do not guess by habit. A wrong type
   makes `/req check` use the wrong numbering rules; changing the type requires re-confirming the layers and document chain.
   **Write the delivery mode in the same step**: `deliveryMode: productized|project-services|managed-service`; absent = `productized`; SOW/UAT/on-site/milestone acceptance = `project-services`; ongoing SLA/on-call/monthly report/renewal = `managed-service`.
   Rules/templates are in `content/delivery-modes/`; do not stuff it into `productType`.
   **Write the brief before spawning**: before spawning any VP for a formal motion, write the brief to
   `.dsh-company/deliverables/<slug>/drafts/ceo.md` — goals/constraints/acceptance, in-room roster, each VP's scope, and the machine-readable ASSIGN lines; the `Brief = …` in each VP's signature line points to this real file. A spawn prompt is not
   a traceable file; spawning without it = dangling signature.

### Brief checklist for named VP dispatch

Every named VP tool (`vp_eng`, `vp_sales`, `vp_cmo`, `coo`, `cfo`) mounts that role's real preset and native `skill` catalog automatically. Even so, every dispatch brief must anchor these exact coordinates on disk before spawning:

- **Role & agent name**: e.g. `cmo` (or `cmo-<short-slug>` if a prior `cmo` exists in this root session — check `list_agents()` first)
- **Brief**: `.dsh-company/deliverables/<slug>/drafts/ceo.md` (on disk before spawn; the VP signs this real path)
- **Signature line**: at the top of the draft `By: <role>｜Version v<N>｜Brief = <brief path>` (copy the real path; do not invent)
- **CHARTER & KB**: `.dsh-company/kb/<role>/CHARTER.md`, `.dsh-company/kb/<role>/journal/`, `kb/org.md`, `kb/policy-lines.md`
- **Output**: `.dsh-company/deliverables/<slug>/drafts/<role>.md` (or `mrd.md`/`prd.md` per `document-map`)
- **Boundary**: do not exceed authority, do not sign for another function; report gaps back via `send_message({ agent: 'lead', message })`

VPs load their native role skills via `skill`, read their CHARTER + KB + `Brief` first, then draft. The `Brief` is a spawn prerequisite: **if the file is not on disk, do not spawn** (write it first).

> **Boundary**: this skill is guidance, not a checklist — it provides a stable entry point and judgment criteria; judgment stays with the executor.
> When this skill applies, **read the full text before acting**; do not guess from the description. Mechanical checks remain with the operator at close-out
> (signature line vs. brief, deliverable tri-state vs. present); this text keeps only what needs context.

## Product-definition motion (new product / new feature)

Default in room = **CMO + VP-Eng**: CMO produces MRD (`drafts/mrd.md`, `MR-###`), VP-Eng takes the MRD and produces PRD
(`drafts/prd.md`, `REQ-###` / `AC-###-#` / slice). **Do not call everyone by default**:
- Add `worker-researcher` only when external market facts are needed (or have the CMO use the web tools first);
- Call VP-Sales only when the motion explicitly asks about **existing customers/pricing**; COO only for **delivery carry**; CFO only for **budget/gross margin**;
- **Two or more artifacts (e.g. MRD+PRD) or multi-function collaboration must use named VPs + shared task board (`team_task_*`) + explicit `send_message({ agent, message })`**; single-artifact single-function motions can invoke that one named VP directly without opening a multi-task DAG;
- **Owner is unique; a missing seat does not mean substitution**: MRD belongs only to CMO, PRD only to VP-Eng; not finding CMO in `.dsh-company/kb/org.md` / `owners.md` ≠ letting VP-Sales act for "market" — fix the roster or report the gap to the user (state which seat is missing and what it affects); only an explicit user instruction is an exception; an old journal's "this deployment has no CMO" does not count.
- DAG: VP-Eng's PRD task `blockedBy` CMO's MRD task; the brief writes the MRD path, no oral paraphrase;
- Close-out: the CEO only merges and `present`s; does not write MRD/PRD; when MRD and PRD conflict on market assumptions/feasibility, keep both conclusions and send them to the CEO for a decision;
- Result check: `/prd check <deliverables dir>` and `/req check <deliverables dir>` are human operator commands per R10 (roles never self-check with shell scripts or leave the workspace; host `present` enforces them together with applicable `/delivery check` rules automatically and denies incomplete drafts). If `present` or the operator reports red errors, return them to VP-Eng/CMO and do not enter engineering.
- **Who is not in the room** is still written in one sentence: "this time I am not calling X because…" (the same honesty as "preserve disagreement").
