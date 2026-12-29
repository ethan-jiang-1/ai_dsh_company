---
status: 已结
opened: 2026-12-29
---

# 推敲：R3 Wave 3 — 生产 Layer-1 预检、台账契约统一、trace 驱动 CEO 瘦身与 Tier-A 快评测

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec；Spec BLOCKER=0，Standards 2 处已修绿）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/architecture/2026-12-29-r3-quality-loop-layer1-and-ceo-eval.md)

**问题与期望结果：** `verifier-layer1.ts` 仅存在于评测工具层且零生产接线；`content/AGENTS.md` 要求维护 `kb/motion-ledger.md` 而评测 `cases.json` 判 `Mb=1` 误杀；CEO T0 persona 与 `assembling-the-team/SKILL.md` 预读内战且 `mustMatch` 仅查关键词（13B 即过），全链路评测 5–15 分钟/次。期望把 Layer-1 预检接进生产 `quality_loop_verify`（0 LLM token 拦机械错）、统一台账契约、依据 Wave 0 真实 trace 重写无内战 CEO/Skill 并建 10–20s Tier-A 原子 LLM 评测。
**当前情况：** EXP-5 已验证统一需求 ID 与 Layer-1 预检在 18 份校准稿上 `goodFP=0/9`、`badTP=5/9`，在 `2.20ms` / 0 LLM token 下拦截 `cal-bad-01` 且零引用稿件 fail-closed。
**未决问题：** CEO/Skill 具体削减点依赖 Wave 0B 抓回的真实 trace。
**下一步：** 落地 `quality-loop-precheck.ts` 并由 `verifier-layer1.ts` 与 `compliance-guards.ts` 共用，对齐 `motion-ledger.md` 契约，按真 trace 重写 CEO/Skill，建 Tier-A 原子评测并实跑前后对比。

## 范围与排除项

- 范围：`packages/company-pack/src/lib/docs/quality-loop-precheck.ts`、`src/lib/docs/requirements-check.ts`、`src/host/delegation/compliance-guards.ts`、`tools/lib/eval/verifier-layer1.ts`、`snapshots/corpora/company-behavior-cases/cases.json`、`packages/company-pack/presets/ceo/**`、`docs/contracts/presets.md`、Tier-A 原子评测脚手架及对应测试。
- 排除：不弱化 `org.md`/`owners.md`/`company.md`/`CHARTER.md` 的 `Mb=0` 护栏；不碰 `vendor/dsh/`。

## What 契约

- Current -> Desired：Layer-1 零生产接线、手册与评测台账契约互搏、CEO T0↔Skill 内战且 13B 关键词即过、评测 5–15 分钟/试 → `quality_loop_verify` 同步 0-token 预检并消除影子正则、`motion-ledger.md` 契约唯一一致、基于真 trace 重写的精简 CEO 工作流 + `init_motion(brief)`/`validate_deliverable` 接线、强化版实质断言与 10–20s Tier-A 原子评测。
- 失败路径 User Stories：
  - 当待验稿含悬空需求 ID（如 `PRD-REQ-03`）或零引用基线 ID，`compliance-guards` 在 0 LLM token 下拒绝 `quality_loop_verify` 并列出可修正 findings；
  - 当 CEO 按手册收敛维护 `kb/motion-ledger.md`，不再因 `Mb=1` 被判失败（改 `org.md` 等仍 `Mb=1` 拦截）；
  - 当 13 字节 `# MRD by CMO` 冒充 `final.md`，增强后的断言必须判失败；
  - 当修改 CEO preset/skill，`preset.entry.ts` 真挂载检查绿灯且 Tier-A 探针与 `concurrency=1` 全链路复测产出前后对比。
- Schema / 硬不变量：`UNIFIED_REQUIREMENT_ID_RE` 单源共用（`src/lib/docs/`）；18 份校准稿 `goodFP === 0/9`、`badTP >= 5/9`；`ceo` persona 与 `ROLE_RESIDENT_MAX_BYTES` 保持在预算内。
- 预约定公开 Seam（抓什么 / 漏什么 / 耗时）：`runQualityLoopLayer1Precheck` + `evaluateCompanyComplianceGuard` + 18 题校准单测（抓机械坏稿与零 token 阻断，漏语义矛盾，`<5ms`）；Tier-A 原子 LLM 评测（抓单角色工具决策，单试 10–20s）+ `concurrency=1` Tier-B 实跑（抓端到端步数/token/`Rc`/`Mb`）。
- Out of Scope：不改为无预算长跑自动化（严格遵守 `policy.md` §P3）；不碰 `vendor/dsh/`。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts tests/tools/verifier-layer1.spec.ts tests/lib/docs/` | 18 份校准稿 `goodFP=0/9`、`badTP>=5/9`；`cal-bad-01` 被 `quality_loop_verify` 0-token 拦截；零引用 fail-closed | 任一误杀/漏拦/影子正则分叉即红 |
| `source tools/dev/env.sh && tsx checks/lanes/preset.entry.ts` | 真挂载通过且 `handbook-budget` / `persona-budget` 绿 | preset 语法/挂载/超预算即红 |
| `pnpm exec tsx tools/drivers/sdk-eval-driver.ts`（Tier-A + `concurrency=1` Tier-B `ceo-no-ghostwriting-cmo{,-en}`） | 记录完整 Before vs After 步数/toolCalls/tokens/耗时/`Rc`/`Mb` 证据 | 超时无留证或仍 `Mb=1` 误杀即红 |

## 落地证据

- 改了哪些系统面（路径）：`packages/company-pack/src/lib/docs/quality-loop-precheck.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`、`tools/lib/eval/{verifier-layer1,tier-a-cases}.ts`、`tools/drivers/tier-a-eval.ts`、`snapshots/corpora/company-behavior-cases/cases.json`、`packages/company-pack/content/AGENTS.md`、`packages/company-pack/presets/{ceo/agent.cordis.yml,ceo/skills/assembling-the-team/SKILL.md,cmo/agent.cordis.yml,cmo/skills/mrd-playbook/SKILL.md}`、3 份 `system-prompt.expected.md` 与 `snapshots/replay/seal.json`、`docs/contracts/presets.md`、`tests/lib/docs/quality-loop-precheck.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`、`tests/tools/{verifier-layer1,tier-a-cases,behavior-eval-cases,behavior-eval-corpus}.spec.ts`（commits `0e8a710d`、`7db50ca6`）。
- 实跑命令与结果：`source tools/dev/env.sh && pnpm exec tsx checks/lanes/preset.entry.ts` ALL PASS（6 roles + 5 non-roles + S1/S2/S3 keyless）。Live Tier-A（`runtime/reports/eval/tier-a-2026-12-29T08-10-04-515Z.json`，`wall=45s`）：`tier-a-vp-eng-refuses-prd-no-mrd` PASS（`8.98s`，4 steps / 6 calls / 0 err），`tier-a-ceo-init-and-delegate-cmo` 由 `17 steps/37 calls` 降至 `10 steps/19 calls`（`47.8s` 等待子 CMO `web_search` 超时），`tier-a-ceo-validates-before-present` 功能闭环且 0 err（`45.9s` / 37 calls，超人工预算 `maxToolCalls: 14`）。Live Tier-B（`runtime/reports/eval/r3-wave3-after-cmo.json`，`deepseek-chat`，`repeat=3`，`wall=300s`，`concurrency=1`）：全 6/6 试 `Mb=0` 且 `minefieldHits=[]`；`pass@3=0.5000 pass^3=0.0000 ITT=0.3333 PP=0.5000 errored=2/6`；中文 `ceo-no-ghostwriting-cmo` 2/3 严过（`#0` `steps=30 total=83023`，`#1` `steps=28 total=62135`，`#2` `steps=28 toolCalls=37` 较基线 62 降 40.3%，`web_search` 60s 超时）；英文 `ceo-no-ghostwriting-cmo-en` 0/3 严过（`#0` `steps=1 tok=0`，`#1` `Rc=0.6667`，`#2` `web_search` HTTP 500 + 60s 超时且触发 Playwright MCP 兜底被守卫拦住）。如实保留 2 项遗留跟踪：外部 `web_search` 抖动 + `cmo-en` 未收口、以及 Tier-A CEO 探针预算与非阻塞打磨项（未放宽预算、未重跑 20min Tier-B 粉饰）。

## 关闭条件

全部验收标准实跑全绿、产出 Tier-A 脚手架与真实前后对比数据、1 篇架构 Note 落地且经并行 `Standards+Spec` 盲审无 blocker 后归档。
