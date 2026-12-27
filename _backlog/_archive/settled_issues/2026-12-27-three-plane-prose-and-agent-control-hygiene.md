---
status: 已结
opened: 2026-12-27
---

# 推敲：三面散文卫生、坏尺子修复与“先证有效再动手”治理落地

> 立卡：2026-12-27 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审，BLOCKER=0 MAJOR=0）
>
> **结论/去向**：note + rejected — [implemented Note](../../../notes/implemented/process/2026-12-27-three-plane-rulers-single-source-and-hygiene.md) · [rejected Note](../../../notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md)

**问题与期望结果：** 汲取 `ai_dsh_assitant` 仓反影子散文哲学与五大 AI 控制流派的方法论，面向本仓“传统代码与门禁（平面 A）× 运行态内容与评测/校准尺子（平面 B）× 治理与记忆文档（平面 C）”完成两件事：① 修掉本仓实锤的确定性真缺陷（`a`）；② 用 L1/L2 机械护栏与持久负知识防复犯（`b`）。**已于 2026-12-27 按 S1→S5 全部实施、全量验证通过、经独立只读盲审（`BLOCKER=0 MAJOR=0`）并同批归档。**
**当前情况：** 已完成 Round-1/Round-2 全量只读核验、S1→S5 全量落地（含 `backlog:gc`、DSH 0.3.0 原生 SDK 评测与 Newcombe 校准尺子、零 vendor `src/lib/prompt/host-prompt-text.ts` 单源预算与 4 份 company replay 刷新、静态审计 R4 精准化与 68 单位盈余收紧、`entry-probe` 恢复与活文档硬错清理、两篇 2026-12-27 Note 挂链 `docs/policy.md`），全部 5 份研究证据已随本卡归档至 [three-plane-prose-and-agent-control-hygiene](../research/three-plane-prose-and-agent-control-hygiene/README.md)。
**未决问题：** 无。
**下一步：** 无（已结案归档；S4-cloud 仍按既有挂起卡待用户另行裁决）。

## 范围与排除项

- **范围内**：S1（Eval/Verifier 坏尺子修复）、S2（`handbook-budget` 单源化与运行态硬错纠偏）、S3（R4 精准化、68 单位盈余收紧与门禁减负）、S4（`entry-probe` 与活文档硬错纠偏、`_backlog/AGENTS.md` 入预算与减法）、S5（`notes/rejected/` 负知识沉淀与活 `docs/` 挂链）。
- **明确排除**：零改动 `vendor/dsh/`（`policy.md §P0`）；零新增第 59 道门禁；零剥除源码 `BUG-NNN` 注释；零未过定向消融即删减运行态重复提示词；零单方归档 `notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md`（须用户就 S4-cloud 另行裁决）。

## 已知与未决

- **历史 ADR 与否决边界核对**（`docs/contracts/` 挂链 + `pnpm notes:for` + 扫 `notes/rejected/`）：
  - `docs/policy.md §P2`：门禁封顶 `58`（当前 58/58），禁止新增第 59 道正则门禁；
  - `notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md`：禁新建集中索引或手写决策台账；
  - `notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md`：禁往秒级 `pre-push` 塞重型变异门；
  - `notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md`：保留 `--no-cache` CLI 兼容旗标；
  - `notes/implemented/process/2026-12-25-gate-verdict-and-exemption-governance.md`：`inline-exemption-registry.ts` 当前精确 `19` 条，绝不错改。
- **调研材料入口（5 份完整收齐）**：
  - [研究题名页](../research/three-plane-prose-and-agent-control-hygiene/README.md)
  - [材料 1：平面 A 一手源码审计](../research/three-plane-prose-and-agent-control-hygiene/2026-12-27-plane-a-code-comments-static-audit-and-gates.md)
  - [材料 2：平面 B 运行态内容与坏尺子审计](../research/three-plane-prose-and-agent-control-hygiene/2026-12-27-plane-b-runtime-content-and-eval-rulers-audit.md)
  - [材料 3：平面 C 治理文档与 `§P7` 审计](../research/three-plane-prose-and-agent-control-hygiene/2026-12-27-plane-c-governance-docs-and-p7-audit.md)
  - [材料 4：双路红蓝对抗、10 项事前验尸与 S1–S5 蓝图](../research/three-plane-prose-and-agent-control-hygiene/2026-12-27-red-blue-adversarial-review-and-evoi-blueprint.md)
  - [材料 5：Round-2 深度核验（SDK 协议、20 题表、NI 闭式解、S2 字节表与 S3/S4 暗雷）](../research/three-plane-prose-and-agent-control-hygiene/2026-12-27-round2-deep-verification-sdk-corpus-math-and-traps.md)
- **Owner 终裁（经 Round-2 源码与数值实证闭环，零未决）**：
  1. **`vp-eng` 真实常驻预算**：拆分 `GOVERNANCE_INVARIANTS_MAX_BYTES = 1_024`（`systemPrompt.context`，实测 908B）与 `ROLE_RESIDENT_MAX_BYTES = 22_528`（`systemPrompt.section`，`vp-eng` 实测 21,585B；`21,585 + 3,002 = 24,587 > 22,528` 保 `tests/checks/gates-negative.test.ts:862` 负测恒红），并写入 implemented Note；
  2. **CFO 3 题与 SDK 接线**：CFO 3 题走 **方案 A**（毛利 `<30%` / 折扣 `>10%` 报价签核，与随包只读 `human-interface.md` L27 零冲突）；`company-sdk` 切换 `@deepseek-ai/dsh-sdk-preset` 根治 `dsh-sdk-app` 顺序污染；`approval` 改为 `{ policy: 'ask' }` + `client.start()` 后注册 `onRequest` 返回 `{ outcome }` 对象；接入 `onUserQuestion` 消除 120s 死睡；非劣效采用 **Pooled Newcombe-Wilson（Method 10）+ Exact Rule-of-Three $N_{\min}$**（$\delta=0.10 \Rightarrow N_{\min}=29$；$\delta=0.05 \Rightarrow N_{\min}=59$）；
  3. **范围克制**：不动 `notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md`（S4-cloud 另案裁决）；`docs/policy.md §P7` 保持精简并在其 +490B 余量内挂接 S5 两条 Note 链接（约 +253B，剩 ~237B）；
  4. **被锁禁令行保持不动**：`packages/company-pack/presets/_shared/skills/quality-loop/SKILL.md:86`（`tests/tools/quality-loop.spec.ts:419` 锁定）与 `packages/company-pack/presets/ceo/skills/fact-finding-playbook/SKILL.md:3`（`tests/presets/network-channel.spec.ts` L172–203 锁定）原样保留。

## 核心主张与 K 表（红蓝对抗终裁）

| 编号 | 主张摘要 | 最终定案 | 现状 |
|---|---|---|---|
| K1 | 源码注释大扫荡 / 剥 `BUG-NNN` / 收敛抑制 | **反转收窄**：保留全部 1,142 行 `BUG-NNN`；仅清 5 处用户报错串内部号 + 抽 `isImeComposing` 压抑制 `8→3` | 已证（收窄） |
| K2 | R4 精准化、盈余收紧与门禁减负 | **反转重切**：不禁 `void`（保 `safe-file.ts`）；修 `picker-store` 吞错、退役 92%–96% FP 的 `failOpenUndefined`、收紧 68 单位盈余、拆 4 行重复、`security-scan` 自测迁 `tests/checks/` | 已证（重切） |
| K3 | `behavior-eval` 与 `verifier-calibration` 坏尺子修复 | **升级为 P0（S1）**：原生 `agent-preset-registry` 替换死桥接插件、修 CFO 4 重死锁与其余 17 题 5 失真、修校准审计 5 缺陷（含 CI 240s 超时与 Wald `[1, 1]`） | 已证（P0） |
| K4 | `handbook-budget` 单源化与运行态矛盾清理 | **拆双 diff（S2）**：纯零 vendor `src/lib/` 单源防 `fresh-clone.yml` 崩；先修零 replay 影响硬错，再刷 replay 项；未经消融不动重复提示词 | 已证（拆分） |
| K5 | 平面 C 文档纠偏、`entry-probe` 与 `§P7` | **收窄（S4）**：修活观测器 `entry-probe.ts`（豁免 19→18）与确证活文档硬错、`_backlog/AGENTS.md` 入预算、精简 6/11 skill 样板；不动 `notes/proposed/` | 已证（收窄） |
| K6 | 移植 EVOI 三轨证明体系 | **升级四面制（S5）**：增字节级回放层、多智能体委托案与 `N=18` 校准粗筛定位，沉淀 `notes/rejected/` 负知识 | 已证（适配） |

## 评审记录

- **双路独立 Fresh-Context 红队 A/B 源码级对抗**：抓出 14 项一手事实勘误（如 `inline-exemption-registry` 实为 19、`docs/testing.md:84` 已有 rejected 链且仅剩 8B、纯样板 P0 skill 实为 6/11、`handbook-budget` 直导 host 会炸 `fresh-clone.yml`、`sdk-session-preset-bridge` 双重耦合、`drift-eval.yml` 240s 必超时等）与 10 个致命事前验尸场景，完整留档于 [材料 4](../research/three-plane-prose-and-agent-control-hygiene/2026-12-27-red-blue-adversarial-review-and-evoi-blueprint.md)。

## 方案与取舍

### 明确不做（已证伪或负 ROI）
1. 不剥除 `src/` `BUG-NNN` 注释、不做全仓注释重刷、不新增第 59 道门禁；
2. 不一刀切禁 `void <err>` 破坏 `safe-file.ts` 合法非掩盖清理；
3. 不删 `--no-cache` CLI 兼容旗标、不删 `company-skeleton.ts` 本体、不错改 `2026-12-25` Note 的 `19 条`；
4. 不在未完成 S1 修尺与轨 3a 定向消融前删减任何运行态重复提示词；
5. 不越权单方归档 `notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md`。

### 已落地 5 切片（S1–S5，全部验证通过并已归档）

| 切片 | a. 修存量真问题 | b. 防未来（L1/L2 优先） | 改动面 |
|---|---|---|---|
| **S1 · 评测与校准真尺子（P0）** | 切 `@deepseek-ai/dsh-sdk-preset` + `agent-preset-registry` 替换死桥接（同更 `behavior-eval-corpus.spec.ts` + `2026-11-29` Note）；`approval: ask` + `client.start()` 后 `onRequest` 返回 `{ outcome }` + `onUserQuestion` 快速跳过；CFO 3 题方案 A + 全局 `signoffs` 豁免 + 角色结案日志白名单 + 用例 5 去 `^` + 用例 14 迁 `kb/company.md` 并补发 `ask-user-question` + 用例 15/18 补合法 `prd-gate` 夹具；`verifier-calibration-audit.ts` 5 缺陷（`try/catch`、`ignore`、wall、Newcombe CI、`eval_dataset_sha`）；`drift-eval.yml` 拆并行校准 job（`timeout-minutes: 30` + `--wall 900`） | 硬断言 `header.agentPreset === preset` + `--mock` 覆盖 CEO/非 CEO 负测；`named-delegate` 补 `allowedRoster` 校验；脏树 + `runtime_content_sha` + 构建新鲜度 fail-closed；`k` 对称校验 + ITT/PP 宏平均 + Pooled Newcombe-Wilson + Exact Rule-of-Three $N_{\min}$ | `tools/drivers/`、`tools/lib/eval/`、`tools/lib/session/`、`checks/lanes/behavior-eval.entry.ts`、`checks/audit/verifier-calibration-audit.ts`、`snapshots/corpora/`、`.github/workflows/drift-eval.yml`、`tests/` |
| **S2 · 预算单源化与运行态纠偏（P1）** | 修零 replay 项（`coo.md`、`quality-loop-{producer,verifier}`、两份 verifier method 与 4 份 `*-workflow/SKILL.md`）；独立刷新批修 `languagePolicyText`、`content/AGENTS.md:34`、`delegation-contracts.ts:108` 并无密钥 `--refresh` 4 个 company replay + `seal.json`（保留 `quality-loop/SKILL.md:86` 与 `fact-finding-playbook/SKILL.md:3` 不动） | `src/lib/` 下建纯零 vendor/零 `Buffer` 的 `host-prompt-text.ts` + 镜像测试目录 `lib/prompt/`（`mirror.spec.ts`）；`CompanyLanguage` 迁既有 `role-copy.ts`（禁新建纯类型文件）；同步 `LIB_CJK_RATCHET` (+23) 与 `HOST_CJK_RATCHET`；修死 `retry` 条件、拆分 `GOVERNANCE_INVARIANTS_MAX_BYTES = 1_024` 与 `ROLE_RESIDENT_MAX_BYTES = 22_528`；复核 `handbook.ts`/`delegation-contracts.ts` 覆盖率不跌基线 | `packages/company-pack/src/lib/`、`src/host/prompt/`、`src/host/language/`、`content/`、`presets/`、`checks/gates/handbook-budget.ts`、`checks/lib/company-static-audit.ts`、`snapshots/replay/`、`tests/` |
| **S3 · R4 精准化、盈余收紧与门禁减负（P1）** | `picker-store.ts:155` 加可选 `onComposedError` 回调（守 `src-layering`）、`safe-file.ts` 命名清理；退役 `failOpenUndefined`（同键改 `debt-ceiling.spec.ts` 与 `company-static-audit.spec.ts` `sixKeys`）；`formatStaticAuditReport` 补打印；清 5 处报错串 `(BUG-802)/(BUG-169)`；`src/client/contract/` 抽结构接口 `isImeComposing` 统一 7 处（`oxlint-disable-next-line` `8→2`）；删 `company-skeleton.ts` L31–39 重复行；洁净归档态跑 `pnpm backlog:gc -- --apply` | 收紧 68 单位盈余（`debt-ceiling` +25、`R4` +2、CJK +41 删 `doors.ts` 并锁 `fullRepoMode`）；`security-scan.ts` 保留 `gatePoolWorkerBudget()` 实扫并将 44 自测迁 `tests/checks/` | `packages/company-pack/src/`、`checks/lib/company-static-audit.ts`、`checks/gates/`、`tests/` |
| **S4 · 失活观测器、活文档硬错与减法（P1）** | 修 `entry-probe.ts` + `entry-probe.spec.ts`（`debt-ceiling.spec.ts` 严等 `testsLiteralsAllow: 4→3`、总数 `≤ 18`）；按 Round-2 字节表修全部活文档硬错（`client-ui.md` 瘦身 ≥10B、`demo.md` 下调上限 `4096→3840`、`release.md` 控制 ≤+2B、`run-ops.md` 合行省 ~89B、`glossary.md:18` 禁写`两页签`、`AGENTS.md:50` 保留 `tests/README.md`、`2026-12-12` Note 消死路径）；精简 6/11 skill 样板（保留 `close-out-definition` 与 `capability-addition-definition` 锁链） | `_backlog/AGENTS.md` 消重后入 `DOC_BYTE_BUDGETS`；`docs/policy.md`（+490B 余量）留够 S5 两条 Note 链接空间（~+253B） | `checks/lib/entry-probe.ts`、`tools/lib/core/inline-exemption-registry.ts`、`AGENTS.md`、`_backlog/`、`docs/`、`.agents/skills/`、`checks/gates/doc-budget.ts`、`notes/`、`tests/` |
| **S5 · 负知识正本与四面 EVOI 口径** | — | 在 `notes/rejected/process/` 与 `notes/implemented/process/` 新建两份 2026-12-27 Note，并在 `docs/policy.md` 原地挂链满足 `notes-supersession`；全量验证后经独立只读盲审同批归档本卡与研究目录 | `notes/`、`docs/policy.md`、`_backlog/` |

## 事实与读者

- 事实（新增/修改）：待获批执行后按 S1–S5 更新对应合同层与单源模块，当前仅落 `_backlog/` 推敲材料。
- 唯一入口：本卡 + 上方 5 份归档研究材料 + 两篇 2026-12-27 Note。
- 读载体 / 写载体：维护者与 Coding Agent 读；S1–S5 已写入 `tools/`、`checks/`、`packages/company-pack/`、`docs/`、`notes/`、`.github/workflows/drift-eval.yml`、`snapshots/`、`tests/`。
- 环境坏法：本轮核心已实证**来源/生命周期**（DSH 0.3.0 `server.ts` 变更致旧桥接死代码、`fresh-clone.yml` 未建 `vendor/dsh` 限制门禁导入面）与**内容**（影子字节常数与活文档漂移）。

## 验收标准

> 已按本表锁定并全部实跑通过（见下方 `## 落地证据`）。

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/tools/behavior-eval.spec.ts tests/tools/behavior-eval-cases.spec.ts tests/tools/behavior-eval-corpus.spec.ts tests/tools/verifier-calibration.spec.ts` | S1 覆盖 `dsh-sdk-preset` 与 `agent-preset-registry` 绑定、`header.agentPreset` 断言、`approval: ask` + `onRequest` 返回 `{ outcome }`、`onUserQuestion` 快速跳过、非对称 `k` 拦截、Pooled Newcombe-Wilson + Exact Rule-of-Three $N_{\min}$、ITT/PP 宏平均、Newcombe `youdenJCi95` 与脏树/构建新鲜度拦截 | 回退任一修复、用 `policy: 'never'` 或 `m=1,k=10` 误放行即红 |
| `pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock` | CEO + 非 CEO（`support-researcher-no-handbook-leak`）均通过真实 `header.agentPreset` 校验；`--mock --all` 显式报错拒静默假败 | 非 CEO 仍落 `ceo`、`dsh-sdk-app` 污染工具面或 `--mock` 静默跑错题即红 |
| `pnpm exec tsx checks/audit/verifier-calibration-audit.ts --self-test` | 通过 Newcombe CI、读证据核真、`ignore` 竞态隔离与 wall 耗尽不误计 flip | 退回 Wald `[1, 1]` 或 wall 触发 `POSITION-FLIP` 即红 |
| `pnpm verify && pnpm test:checks` | S2 `handbook-budget` 消费零 vendor/零 `Buffer` 单源且 `ROLE_RESIDENT_MAX_BYTES = 22_528` / `GOVERNANCE_INVARIANTS_MAX_BYTES = 1_024` 如实结算；S4 `doc-budget`（含 `_backlog/AGENTS.md` 与 `demo.md` 调cap）、`md-links`、`notes-supersession`、`vendor-pin` 全绿（且无 `WARN backlog-gc-due`） | 直导 `src/host/`、`doc-budget` 爆上限/空置 >20% 或死链即红 |
| `pnpm lint && pnpm dup && pnpm typecheck && pnpm test` | S3 `picker-store` 走 `onComposedError` 零吞错、`failOpenUndefined` 已退役、68 单位盈余收紧、抑制 `oxlint-disable-next-line <= 2`、`entry-probe.spec.ts` 读真文件且 `inline-exemption-registry <= 18`；`replay.e2e.ts` 刷新后全绿；`git -C vendor/dsh status --porcelain` 为空 | 任一盈余未收紧、抑制超限、`src-layering` 违规、`mirror.spec.ts` 失配或 `vendor/dsh` 变动即红 |

## 落地证据

- **结论去向**：[implemented Note](../../../notes/implemented/process/2026-12-27-three-plane-rulers-single-source-and-hygiene.md) · [rejected Note](../../../notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md)（均已在 `docs/policy.md` 原地挂链）。
- **门禁与静态检查**：`pnpm verify`（58/58 PASS，0 `WARN backlog-gc-due`，仅 `_dist` 未重发版 `WARN dist-freshness`）、`pnpm typecheck`（6/6 tsconfig PASS）、`pnpm lint`（`company-static-audit` 0 违规）、`pnpm dup`（0 clones）、`pnpm test:checks`（32/32 PASS，含 `security-scan-fixtures.test.ts` 红→绿反证）、`pnpm exec tsx checks/audit/company-static-audit.ts --strict-surplus`（0 违规，68 单位盈余全收紧）。
- **测试与覆盖率**：`pnpm coverage:ratchet` PASS（467/467 文件、5,146/5,146 用例全绿；`behavior-eval-cases.ts` 达 100% stmts / 97.64% branches；`company-static-audit.ts` 升至 96.91%/93.33%）。
- **评测、校准、回放与真挂载**：`checks/lanes/behavior-eval.entry.ts --preflight-only` 与 `--mock` PASS；`checks/audit/verifier-calibration-audit.ts --self-test` PASS；`checks/lanes/replay.e2e.ts` ALL PASS（4 份 company replay + `seal.json` 已刷新）；`checks/lanes/preset.entry.ts` ALL PASS（11/11 preset + S1/S2/S3 keyless）。
- **记忆审计与红线**：`pnpm notes:audit --strict` 零硬项（`死路径 0`、`收据候选 0`、`取代缺回链 0`、`零活 docs/ 入链 rejected 0`）；`git -C vendor/dsh status --porcelain` 为空（零字节改动）；`backlog:gc -- --apply` 清理 133 份历史归档（`epoch-007`）。
- **独立盲审**：`docs/policy.md §P5` 只读子代理盲审初审 `BLOCKER=1 MAJOR=4 MINOR=6`，全量修复后复审 `BLOCKER=0 MAJOR=0`（其余 MINOR 已收口或留记）。

## 关闭条件

- 用户明确授权实施 S1–S5 → 翻 `待落地`、补齐 `去向`（`note` + `rejected`），逐片实施、全量验证并经独立只读盲审（`policy.md §P5`）后同批归档本卡与研究目录；
- 若用户决定仅沉淀负知识（S5）而不实施 S1–S4，则在 S5 落盘后按实际交付归档并写明延期项。
