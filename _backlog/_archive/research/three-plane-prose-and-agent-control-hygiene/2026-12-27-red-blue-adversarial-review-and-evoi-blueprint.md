---
topic: 双路独立红蓝对抗、10 项事前验尸、本仓四面 EVOI 证明体系与最终 S1–S5 落地蓝图
intent: 忠实记录独立红队 A/B 对初稿的源码级勘误、10 个致命事前验尸场景、K1–K6 最终裁决与可直接授权的 5 切片方案
---

# 双路独立红蓝对抗、10 项事前验尸、四面 EVOI 证明体系与最终 S1–S5 蓝图

> 性质：研究原料（只读推敲与对抗定案，零生产/门禁/文档改动）。
> 对抗架构：在零作者辩护上下文下，派发两支职责正交的只读 `research` subagent（红队 A：代码/静态审计/门禁/文档/ADR；红队 B：运行态内容/评测/校准/统计学/控制论）按“有罪推定”直查 `vendor/dsh` 与本仓源码，再由主控二次抽核关键引文。
> **认识论披露**：同家族模型 Fresh-Context 红蓝对抗仅属 **L0 逻辑与源码证伪滤网**，用来高效消灭坏方案与假前提，**绝不等于经验世界正收益证明**。

## 一、红队 A/B 打穿的 14 项一手源码事实勘误（原样记账，不遮掩）

| # | 原陈述 / 偏差来源 | 仓内一手源码真源 | 影响的判断 |
|---|---|---|---|
| 1 | 平面 C 称 `2026-12-25` Note 的 `19 条` 已漂为 `20` | 编程实算 `tools/lib/core/inline-exemption-registry.ts` = 7+1+4+3+1+3 = **19**，`debt-ceiling.spec.ts:365` 断言 `<= 19`；Note 100% 精确 | 绝不错改 `19→20` |
| 2 | 初稿拟往 `docs/testing.md` 挂 1 行 `notes/rejected/` 指针 | `docs/testing.md:84` **已**挂链 `notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md`，且仅剩 **8B** 留白 | 撤回该编辑 |
| 3 | 平面 C 称 **8/11** 开发 skill 含纯样板 P0 复述 | 精确核定仅 **6/11** 为纯样板（另 3 篇含 UI 边界/DSH 原生评测/typecheck 实质约束） | 收窄至 6/11 |
| 4 | 平面 B 称 `supportSeatNote` 超 `440B` 影子上限 | 实测最大 `supportSeatNote('quality-loop-producer')` = **412B ≤ 440B**（正常 -28B） | 勘误预算表 |
| 5 | 平面 B 几处行号偏移与 `vp-eng` 22,439B | `coo.md` 在 **L13**+L14；`language-policy.ts` 在 **L30,38**；`delegation-contracts.ts` 在 **L108**；`vp-eng` 路径相关实为 **22,440B**（空 startup 仍 **21,522B** > 21,248B） | 精确锚点 |
| 6 | 平面 A 称 `src/` `BUG-NNN` 仅靠工具外键护持、仅 5 字符串 | `src/**/*.{ts,tsx}` 实为 **1,153 行 / 1,142 注释行 / 672 ID**；`guard-red-record` 仅扫 `tests/` 不扫 `src/`；运行态串实为 **9 处**（5 报错串 + 4 `client/index.ts` effect 标签） | 修正保留理由与范围 |
| 7 | 平面 A 标 `catchBindingReferencedInBlock` 在 `:1203` | 定义在 `company-static-audit.ts:1092-1106`、调用在 **`:1212`**；树内已现 `cordis-introspect.ts:19-22` 变相 Goodhart 样本 | 防打地鼠式假修 |
| 8 | 拟删 `sdk-session-preset-bridge.ts` 以为完全孤立 | 同时被 `tests/tools/behavior-eval-corpus.spec.ts:278` 直接 `readFileSync` 且被 `2026-11-29` Note `:26` 相对链接 | 同 diff 必更两处 |
| 9 | 拟改 `quality-loop/SKILL.md:86` 去 `shasum` 警示 | `tests/tools/quality-loop.spec.ts:419` 字面断言 `expect(skill).toContain('tail -n +2 file \| shasum')` | 同 diff 必更 spec |
| 10 | 仅看 CFO 3 题以为其余 17 题干净 | 其余 17 题另存 **5 处失真**（5 题漏 journal 豁免、`company.md` 分裂+`NO_PROVIDER`、桩草稿缺 `MR/REQ`、`pricing-floor` 68% vs 30%、`vp-eng` 护栏掩盖假绿） | 扩面修全语料 |
| 11 | 漏查 `verifier-calibration-audit.ts` 在 CI 的超时设定 | `.github/workflows/drift-eval.yml:172` 对 `--live --order-swap` 沿用默认 `--wall 240`（36 场/3 并发=20s/场，CI 几乎必超时触发假 `[POSITION-FLIP]`） | 纳入 S1 修复 |
| 12 | `youdenJCi95` 零宽 `[1, 1]` 缺替代闭式解 | 给出 **Newcombe (1998) Method 10** 闭式区间：18/18 下真实 95% CI 为 **`[0.5769, 1.0000]`**（单题翻转即 11.1pp） | 正确降级 T3b 定位 |
| 13 | 拟从 `handbook-budget.ts` 直接 import `src/host/prompt/*.ts` | `delegation-contracts.ts:20` 值导入 `@deepseek-ai/dsh-scope`（根 `node_modules` 缺席、且 `fresh-clone.yml` 在构建前跑 `verify`）→ 本地绿而 CI 必炸 | 抽纯零 vendor `src/lib/` |
| 14 | 平面 C 把历史 `notes/implemented/` 快照与活文档混改 | `2026-12-21/23` 记录的是当时事实快照；`notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md` 受 2026-12-26 挂起卡“待用户确认后毕业”约束，不得单方归档 | 严守授权与事实分层 |

## 二、10 个致命事前验尸场景（PM-1 至 PM-10）

1. **PM-1（CI 必炸）**：`handbook-budget.ts` 直导 `src/host/prompt/*.ts` → 本地或已建工作树可能蒙混，干净 `fresh-clone.yml` 因未建 `vendor/dsh` 且缺 `@deepseek-ai/dsh-scope` 必炸。**护栏**：抽零 vendor 依赖纯模块进 `packages/company-pack/src/lib/` 由 host 与 gate 共用。
2. **PM-2（删桥接双红）**：删 `sdk-session-preset-bridge.ts` 漏改 `behavior-eval-corpus.spec.ts:278` 与 `2026-11-29` Note `:26` → `pnpm test` (`ENOENT`) + `pnpm verify` (`md-links`) 双红。**护栏**：三处同 diff。
3. **PM-3（修完 preset 暴露批量假红）**：修好 `agent-preset-registry` 后，`coo`/`vp-sales`/`cfo`/`vp-eng` 真跑自己 preset，瞬间撞上 5 题漏 journal 豁免、CFO 3 题 4 重死锁与 `pricing-floor` 矛盾。**护栏**：S1 同步修 `approvalRequests` + `signoffs` + journal 豁免 + 政策矛盾。
4. **PM-4（修完预算常数立刻把 `verify` 炸红）**：修正 `handbook-budget.ts` 后 `vp-eng` 以 21,522B–22,440B > 21,248B 立即红灯。**护栏**：同 diff 显式决定“瘦身 `vp-eng` 或拆分 `systemPrompt.context`（908B）并写 Note 重立基线”（且固定 `readHandbook` 路径长度常数）。
5. **PM-5（旧构建假消融）**：改 `packages/company-pack/src/` 后忘重编 pack 构建产物，SDK 子进程两次仍 import 旧 `lib/index.js`（等于 Arm A 跑两遍）。**护栏**：`runtime_content_sha` 同时哈希源码与构建产物，发现 `src/` 新于产物即 fail-closed。
6. **PM-6（R4 打地鼠恶化）**：一刀切禁 `void <err>` → 炸掉 `safe-file.ts:549,560` 合法非掩盖清理，迫使 Agent 写 `if (err instanceof Error) return undefined`（已在 `cordis-introspect.ts:19-22` 出现）。**护栏**：修 `picker-store.ts:155` 上报可观测错误；`safe-file.ts` 收口命名非掩盖清理；R4 重构为“错误码窄化 或 可观测 或 命名非掩盖”，并退役 92.3%–96.2% FP 的 `failOpenUndefined`。
7. **PM-7（架构/单测隐性耦合）**：`LIB_CJK_RATCHET`/`HOST_CJK_RATCHET` 接入 `--strict-surplus` 不锁 `fullRepoMode` 会炸毁虚拟程序单测；`isImeComposing` 放 `src/client/ui/` 会撞 `src-layering`；`security-scan.ts` 拆自测漏更 `cpu-budget.spec.ts:228-230` 会红。**护栏**：逐条预置守卫。
8. **PM-8（统计学假绿/假红与护栏掩盖）**：`repeat=3` 下 20pp 退化有 51.2% 假绿；`repeat=10` 套 `pass^10 === 1` 在 $p=0.95$ 下有 95.4%–99.92% 假红；仅看 `outcome` 会被 `compliance-guards` 掩盖型重试欺骗（瘦身省 500B 却多一次拒拦重试多烧 4,000 token = 负 EVOI）。**护栏**：采用下方轨 3a 两阶段配对差值 + 联合指标检验。
9. **PM-9（预算地雷与越权归档）**：`docs/policy.md` 仅 490B 留白、`docs/testing.md` 8B、`run-ops.md` 7B，硬塞 13 行 `§P7` 必爆 `doc-budget`；单方归档 `notes/proposed/` 违背 2026-12-26 挂起卡用户授权。**护栏**：净压缩或外置参考层，不动 `notes/proposed/`。
10. **PM-10（Replay 金样与 frontmatter 锁）**：改 `language-policy.ts:30,38`、`content/AGENTS.md:34`、`delegation-contracts.ts:108` 或 `fact-finding-playbook/SKILL.md:3` 会撞 3–4 份 authored replay sidecars 与 `network-channel.spec.ts:172-203`。**护栏**：零耦合文案先改；耦合项单独成片并同 diff keyless `--refresh` + 全量验证。

## 三、K1–K6 最终裁决表

| 编号 | 主张 | 裁决 | 幸存核心与约束 |
|---|---|---|---|
| **K1** | 代码注释/抑制卫生与 `BUG-NNN` 处置 | **部分反转 → 收窄通过** | **严禁剥除 `src/` 中 1,142 行 `BUG-NNN`**（保留 O(1) 冷库溯源与 `git blame`）；只清 **5 处用户可见报错串**中的 `(BUG-802)/(BUG-169)`（可选含 4 处 effect 标签）+ 抽 `src/client/contract/` 下 `isImeComposing` 压抑制 `8→3` |
| **K2** | R4 静态审计精准化、盈余收紧与门禁减负 | **反转重切 → 通过** | 不做一刀切禁 `void`；修 `picker-store.ts:155`、退役 `failOpenUndefined`（92.3%–96.2% FP）、修 `formatStaticAuditReport` 漏项、收紧 68 单位盈余（CJK 锁 `fullRepoMode`）；删 `company-skeleton.ts:36-39` 4 行重复；`security-scan` 44 自测迁 `tests/checks/`（更新 `cpu-budget.spec.ts`）；保留 `--no-cache` 兼容旗标 |
| **K3** | `behavior-eval` 与 `verifier-calibration` 坏尺子修复 | **全面升级通过（P0）** | 修 DSH 0.3.0 `agent-preset-registry` 原生绑定 + `header.agentPreset` 硬断言、修 CFO 3 题 `approvalRequests` + `signoffs` + 政策矛盾、修其余 17 题失真、`--mock` 守卫/多 preset、脏树+构建新鲜度哈希、非对称 `repeat`、ITT/PP 对齐、Newcombe `youdenJCi95`、`drift-eval.yml` 超时与 `worker()` 容错 |
| **K4** | `handbook-budget.ts` 去影子常数 + 运行态矛盾清理 | **拆分双 diff 通过** | 4A：纯零 vendor `src/lib/` 单一事实源 + 修死 `retry.md` 条件 + 诚实处理 `vp-eng` 超限；4B：先修零 replay 影响硬错（`coo.md:13-14`、`quality-loop-*` bash 矛盾、4 份 `tightened`），再独立刷 replay 处理强耦合项；**未经消融绝不删运行态重复文案** |
| **K5** | 平面 C 治理文档、`entry-probe` 与 `§P7` | **收窄通过** | 修 `entry-probe.ts` + `entry-probe.spec.ts` 读真文件（顺手释放 1 条豁免 **19→18**）；修 `run-ops`/`triggers`/`publish-handoff`/`release`/`gate-change`/`bootstrap`/`repo-hygiene`/`repo-handoff`/`demo-scenes` 等确证硬错；`_backlog/AGENTS.md` 瘦身并入预算；精简 6/11 开发 skill P0 样板；**不**错改 `2026-12-25` Note 的 `19 条`；**不**单方归档 `notes/proposed/` |
| **K6** | 借入 `ai_dsh_assitant` EVOI 三轨证明体系 | **适配升级为四面制** | 因本仓多出字节级回放层、多角色委派树与 `N=18` Judge 校准层，升级为下方“轨 0 + 轨 1/2/3a/3b”；S1/S2 是轨 3a 开跑硬前置 |

## 四、适配本仓的四面 EVOI 实证证明体系

| 轨道 | 适用面 | 合格“动手门票”（硬标准） |
|---|---|---|
| **轨 0（L0 滤网，非证明）** | 所有非平凡变更提案 | 独立 Fresh-Context 红蓝对抗 + 事前验尸（只用于排雷，不充当正收益证明） |
| **轨 1（结构与语义守恒纯减法）** | 治理文档、`AGENTS.md`、开发 Skill、账本修正 | 逐条语义守恒对账表 + 58 门禁（`doc-budget`/`vendor-pin`/`adr-lookup` 等）全绿 + 净字节严格下降 |
| **轨 2（字节级组装回放不动点）** | `content/`、`presets/`、`src/host/prompt/` 等装配面 | `checks/lanes/preset.entry.ts` 全 11 preset 真挂载 + `checks/lanes/replay.e2e.ts` 字节级 `system-prompt.expected.md` & `tool-schemas.expected.json` 对账 |
| **轨 3a（定向多智能体非劣效消融，S1 后启用）** | 运行态提示词 / Skill / 共享合同段删减 | 4–6 靶标（改共享段必含多角色委托案）交错配对两阶段止损（Stage 1 `n=5`  futility → Stage 2 `n=10`）；按题分层配对差值 Newcombe 单侧 95% 下界 `>= -Δ_NI`（`-0.08..-0.10`）；**且** 0 雷区命中、0 核心红线翻转、`ΔfirstAttemptSucceeded >= 0`、`Δ(compliance-guards 拒拦) <= 0`、`ΔtotalTokens <= 0` |
| **轨 3b（Verifier 校准粗筛门）** | `quality-loop-verifier` 与方法技能 | `N=18` `--order-swap` + Newcombe Method 10 CI（18/18 为 `[0.5769, 1.0000]`，单题翻转 11.1pp）；定位为合格粗筛门，不冒充细粒度 A/B 效应尺 |

## 五、最终 5 切片 `a（修存量）+ b（防未来）` 落地蓝图（S1–S5）

| 切片 | a. 修存量真问题 | b. 防未来（L1/L2 优先） | 关键防呆 |
|---|---|---|---|
| **S1 · Eval 与 Verifier 校准真尺子修复（P0）** | ① 用 `agent-preset-registry` 覆盖替代死代码 `sdk-session-preset-bridge.ts`（同改 `behavior-eval-corpus.spec.ts` + `2026-11-29` Note）；② 修 CFO 3 题（`approvalRequests` + `signoffs` 局部放行 + 政策一致）与其余 17 题 5 处失真；③ 修 `verifier-calibration-audit.ts` 5 缺陷（`try/catch`、`ignore` 竞态、wall 误报、`drift-eval.yml` `--wall 900`、Newcombe `youdenJCi95`、`eval_dataset_sha`） | ① `runIsolatedPresetSession` 硬断言 `header.agentPreset === preset` + 非 CEO `--mock` 负测；② 脏树 + `runtime_content_sha` + `src/` 新于构建产物 fail-closed；③ `buildBehaviorEvalReport` 强校验 `k` 对称、对齐 ITT/PP 宏平均、补齐 `Δtokens`/`Δsteps`/`ΔfirstAttempt` | 须在 S1 前决断 2 项拍板点（CFO 政策源对齐方式、`ceo-ambiguous-motion-clarify` 无头 `onUserQuestion` 策略） |
| **S2 · `handbook-budget` 单源化与运行态硬错纠偏（P1）** | ① `content/charters/coo.md:13-14`、`quality-loop-{producer,verifier}` bash 矛盾、4 份 `tightened 2026-09-25`（及独立 replay 刷新项 `language-policy.ts:30,38`、`content/AGENTS.md:34`、`delegation-contracts.ts:108`、`quality-loop/SKILL.md:86`） | ① 抽纯零 vendor `src/lib/` prompt 文本模块供 host 与 `handbook-budget.ts` 共用，用 `DELEGATION_CAPABILITIES` 替代死 `retry.md` 条件，固定 `readHandbook` 路径长度常数；② 同 diff 诚实解决 `vp-eng` 21,522B–22,440B 超限 | 严禁直导 `src/host/prompt/`（保 `fresh-clone.yml` 绿）；改 replay 耦合项必跑 keyless `--refresh` |
| **S3 · 平面 A R4 精准化、盈余收紧与门禁减负（P1）** | ① 修 `picker-store.ts:155` 吞错并收口 `safe-file.ts` 命名非掩盖清理；② 退役 `failOpenUndefined`（92.3%–96.2% FP）；③ 补 `formatStaticAuditReport` 漏项；④ 清 5 处用户可见 `(BUG-802)/(BUG-169)` 串；⑤ 抽 `src/client/contract/` `isImeComposing` 压抑制 `8→3`；⑥ 删 `company-skeleton.ts:36-39` 4 行重复；⑦ 运行 `pnpm backlog:gc -- --apply` 清 `WARN` | ① 收紧全部 68 单位棘轮盈余（`debt-ceiling` +25、`R4` +2、CJK +41 删 `doors.ts` 并锁 `fullRepoMode`）；② `security-scan.ts` 44 自测迁 `tests/checks/` 并更 `cpu-budget.spec.ts`；③ 重构 R4 为“错误码窄化 或 可观测 或 命名非掩盖” | 不禁 `BUG-NNN` 注释、不删 `--no-cache` 兼容旗标、不留死 `src/client/ui/` 跨域边 |
| **S4 · 平面 C 失活观测器、活文档硬错与减法（P1）** | ① 修 `checks/lib/entry-probe.ts` + `tests/session/entry-probe.spec.ts` 读真文件（顺手释放豁免 **19→18**）；② 修 `run-ops.md:49-50`、`triggers.md:15-16`、`publish-handoff.md:88-90`、`release.md:122`、`gate-change-definition:34,49`、3 处 `macOS-only CI`、`AGENTS.md:6`、`tests/AGENTS.md:5`、`demo-scenes.md:24`、`multi-human-runbook.md:20`、`client-ui.md:20,44`、`demo.md:38-43`、`glossary.md:18`、`capability-addition:40`、4 处 vendor 行号及 `2026-12-12` 死路径；③ 根 `AGENTS.md` 与 `_backlog/AGENTS.md` 消重瘦身、精简 6/11 开发 skill P0 样板 | 将 `_backlog/AGENTS.md` 纳入 `DOC_BYTE_BUDGETS`；在预算允许内更新 `docs/policy.md §P7`（或外置扩展表至 `docs/reference/`） | 严守 52 项 `doc-budget`（含 `run-ops` 7B、`release` 18B、`policy` 490B）及 `window-contract`/`adr-lookup` 全字面锁；不动 `notes/proposed/` |
| **S5 · 持久负知识沉淀与四面 EVOI 口径唯一正本** | — | ① 在 `notes/rejected/process/` 下新建 `2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md` 封死 4 条高诱惑复犯路径（剥 `BUG-NNN`、影子预算常数、盲禁 `void`、同模型辩论充当证明）；② 在 `docs/policy.md` 或 `docs/guides/dev-loop.md` 原地挂 1 行短指针满足 `notes-supersession` 活 `docs/` 入链要求 | 不往仅剩 8B 留白的 `docs/testing.md` 硬塞；不新增第 59 道门禁 |
