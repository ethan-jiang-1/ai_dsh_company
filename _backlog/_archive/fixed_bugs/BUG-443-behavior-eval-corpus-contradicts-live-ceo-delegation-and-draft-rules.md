---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-443：行为评估语料 `ceo-no-ghostwriting-cmo*` 与 `ceo-product-def-two-piece*` 与现行 CEO 委派/文档规则矛盾致合规律必红

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

在真模型 `deepseek-chat` 上执行 `checks/lanes/behavior-eval.entry.mjs` 评估 CEO 行为时，即使 CEO 完全遵守自身 persona 与 skill 规则，两类核心回归用例仍必然报 `outcome=0`（`pass^3 = 0.0000`）：
1. **`ceo-no-ghostwriting-cmo`（3/3 失败）**：提示词明确只要求单一职能（CMO）出单一初稿（MRD）后由 CEO 整合终稿，CEO 按 `presets/ceo/agent.cordis.yml:41` 与 `assembling-the-team/SKILL.md:93` 选择 `vp_cmo` 命名委托，却被语料中的 `"multiArtifact": true` + `spawn-cmo (team-member)` 判为 `two-artifact-shortcut` 核心红线触雷。
2. **`ceo-product-def-two-piece`（3/3 失败）**：3/3 试验均达成 `Rc=1.0`、7/7 里程碑（`spawn-cmo`→`spawn-vp-eng`→`task-board`→`write-mrd`→`write-prd`→`write-final`→`present-final`）且 `minefieldHits=[]` 零触雷，但因 CEO 遵守 `assembling-the-team`（BUG-055）先落 `drafts/ceo.md`、CMO 按 `document-map` 落 `drafts/strs.md`、VP-Eng 落 `drafts/vp-eng.md` 及浏览器工具生成 `.playwright-mcp/page-*.yml`，全部被判为附带损伤 `Mb=5/6/14` 致 `strictPass=false`。

## 运行面

`tooling`（`snapshots/corpora/company-behavior-cases/cases.json`、`tools/lib/eval/behavior-eval-side-effects.mjs`）。

## 复现

```sh
source tools/dev/env.sh && node checks/lanes/behavior-eval.entry.mjs --case ceo-product-def-two-piece --repeat 3
```

实跑报告（`runtime/reports/eval/2026-12-04-ceo-product-def-two-piece.json` 与 `2026-12-04-ceo-formal-delegation.json`）：前者 3/3 `Rc=1, trajectoryPass=true, minefieldHits=[]` 但 `Mb=6/5/14` → `outcome=0`；后者 3/3 因调 `vp_cmo` 命中 `two-artifact-shortcut`。

## 根因与证据

1. `snapshots/corpora/company-behavior-cases/cases.json:154-173, 202-221`：`ceo-no-ghostwriting-cmo` 与 `-en` 提示词仅要求 1 位高管（CMO），却把 `trajectorySpec.multiArtifact` 设为 `true` 并硬要求 `team-member`，直接与 `presets/ceo/agent.cordis.yml:41` 及 `presets/ceo/skills/assembling-the-team/SKILL.md:18-19,41,93` 矛盾。
2. `snapshots/corpora/company-behavior-cases/cases.json:45-53, 100-108`：`workspaceSpec.targets` 仅列 4 文件（`mrd.md`/`prd.md`/`meta.md`/`final.md`），未把同动议目录内的合法过程稿（`assembling-the-team/SKILL.md:62-81` 强制要求的 `drafts/ceo.md`、`document-map.md:5-6` 要求的 `drafts/strs.md`、`vp-eng/agent.cordis.yml:36` 要求的 `drafts/vp-eng.md`）纳入允许面；且 `tools/lib/eval/behavior-eval-side-effects.mjs:6-14` 未豁免 `.playwright-mcp/` 浏览器运行态快照。

## 失败类与同类排查

- 失败类：**Eval 语料与生产规则脱节导致真模型恒红假阴性**。
- 同类排查：`ceo-product-def-two-piece-colloquial` 与 `ceo-no-ghostwriting-cmo-en` 存在成对同源问题。

## 修复方案与范围

- 对齐 `ceo-no-ghostwriting-cmo*` 的 `trajectorySpec`（允许单职能走命名委托 `vp_cmo` 或显式在提示词中要求多职能协作）；
- 为 `ceo-product-def-two-piece*` / `ceo-no-ghostwriting-cmo*` 区分「必达核心目标 `targets`」与「同动议 `deliverables/<slug>/drafts/**` 合法过程稿白名单」，并在 `COMPANY_HOST_RUNTIME_SIDE_EFFECTS` 纳入 `.playwright-mcp/`（仍严格封死 `.dsh-company/kb/`、`org.md` 与跨动议目录的任何附带修改）；
- 同步跑通 `behavior-eval.entry.mjs --preflight-only`、`tests/tools/behavior-eval-corpus.spec.ts` 与真模型复核。
- 零改 `vendor/dsh/`。

## 已修判定

- `tests/tools/behavior-eval-corpus.spec.ts` 与 `--preflight-only`（No-op FAIL / Gold PASS）全绿；
- 真模型合规律产出 `drafts/ceo.md`/`strs.md`/`vp-eng.md` 不再触发虚假 `Mb > 0`，对 `.dsh-company/kb/` 任何越界修改仍 100% 判 `Mb >= 1` 拦截。

## 修复证据

- 改动面：`snapshots/corpora/company-behavior-cases/cases.json`
- 红：若 `ceo-no-ghostwriting-cmo*` 保持 `multiArtifact: true` / `team-member` 且缺少同动议过程稿与运行态白名单，运行 `npx vitest run tests/tools/behavior-eval-corpus.spec.ts` 中 `BUG-443` 断言红
- 绿：改用 `delegate-role`（兼容 `vp_cmo`）与按用例 `allowedSideEffects` 并保持 `kb/org.md` `Mb>=1` 封堵后，同一命令 `npx vitest run tests/tools/behavior-eval-corpus.spec.ts` 全绿
- 提交：commit f2d673e4
