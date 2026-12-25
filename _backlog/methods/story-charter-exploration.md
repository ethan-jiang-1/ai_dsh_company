---
name: story-charter-exploration
description: Run one low-frequency user-story-driven end-to-end exploration round — write Story Charters from manuals and requirements (never from the implementation), run them in a clean real context, report reproducible defects, and answer the lowest-layer question for each finding.
whenToUse: You want to discover user-visible defects in a core product flow by walking a real build as a user, not by reading code. Keep it low-frequency and complementary — the retrospective found only 2/30 recent fixed defects (6.7%; 23.3% with adversarial variants) were story-discoverable in this repo — most escapes live in gates, parsers, audits and tooling. Do not use it as the default bug-hunt channel, and never put it in blocking CI.
---

# Story-charter exploration

**Input:** a user-visible surface with a running build (dev window or `ui-scene --isolated`), the manuals/requirements that define the expected behavior (`README.md`, `docs/`, `packages/company-pack/content/`), and a question to answer.

**Output:** one research item under `_backlog/research/<slug>/` with a Story Charter set, an exploration log, and (when a defect is confirmed) bug cards in `_backlog/bugs/`. The round ends with a written adoption ruling — including "do not spread it".

## Rules

1. **The oracle is the manual, not the code.** Write each expectation from README, `docs/`, the handbook or UI copy. Put `derived_from_sut_code: false` on the charter set. Source is allowed only to choose where to look (grey-box search), never to decide what is correct.
2. **One charter = precondition + ≥2 cross-step actions + visible expectation + backend read-only truth + ≥1 adversarial variant + `no_claim`.** The backend truth is a read-only domain fact (ledger row, session event, catalog count), not a physical table field. Write `no_claim` explicitly (what this charter does not prove).
3. **Repro-First.** Stop at the first anomaly, capture the 1× human-paced repro (screenshot / body text / console / session log) and the backend truth before continuing. Do not tour 20 pages and write from memory.
4. **Black-box oracle, grey-box search.** Using the diff or hotspots to pick the next place to look is fine; using source to decide "expected" is not.
5. **Two clean contexts for a high-risk charter** when budget allows; a single clean context is the minimum.
6. **Keep the exploration one-off.** Scripts live in `runtime/tmp/` (gitignored) and are deleted after the round. Never leave an E2E script as a regression asset.
7. **Every confirmed defect gets the lowest-layer answer** in its bug card (`## 最低层下沉`): which is the cheapest layer that can still see it (keyless unit → slot runtime → whole-client → host persistence → replay → browser lane)? If the answer is "only the real browser", say so and name the existing lane. Do not add a new E2E lane for a story finding.
8. **Do not add a gate for this.** Gate ceiling is 58; if the finding is a rule, put it in the existing owner (`_backlog/bugs/README.md` template, `docs/testing.md`, `test-asset-definition`), not a new gate file.

## Steps

1. **Pick 1–3 core flows** (what the user actually does). Write 10–20 Story Charters into `_backlog/research/<slug>/<date>-story-charters.md`. Mark sources and `no_claim`.
2. **Run** each charter against a real build with a one-off Playwright/CDP harness (`runtime/tmp/...`): open a fresh context, do the steps, read the visible text, compare with the backend truth. Real-model calls are allowed when the story is about the agent; keep them few.
3. **Confirm** an anomaly: reproduce it once more from a clean context, then write the bug card — `## 症状` / `## 运行面` / `## 复现` (a runnable command or a reproducible step file) / `## 根因与证据` / `## 失败类与同类排查` / `## 最低层下沉` / `## 修复方案与范围` / `## 已修判定`. Record the evidence path. Check `_backlog/_archive/fixed_bugs/` for a duplicate first.
4. **Check the whole regression suite too**: a run of `pnpm test` at HEAD can find real reds unrelated to the story (this round found BUG-1182/1183 this way). File them; do not fix them unless the user says so.
5. **Retrospective (mandatory before spreading).** Sample 20–30 recent fixed bug cards and classify: `Y` story-discoverable / `P` only adversarial or data-shape / `N` infra. Compute the rate. If Y is low, write "do not spread it" and stop.
6. **Write the adoption ruling** in the research item and the issue card: what is adopted (usually only the charter-as-input and the lowest-layer line), what is not, and what would reopen it.

## Done when

- [ ] Story Charter set exists with sources, `derived_from_sut_code: false`, adversarial variants, `no_claim`.
- [ ] Exploration log records every run's result (pass / anomaly / unconfirmed observation) and the evidence path.
- [ ] Each confirmed defect has a bug card with a runnable repro, measured output, failure class, dedupe note and `## 最低层下沉`.
- [ ] The retrospective is written and the adoption ruling states whether to spread it.
- [ ] `pnpm verify` is green; `pnpm test` reds are either filed as bug cards or explained.
