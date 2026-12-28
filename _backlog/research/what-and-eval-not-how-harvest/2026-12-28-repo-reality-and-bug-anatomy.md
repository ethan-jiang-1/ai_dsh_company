---
topic: 本仓现状与 1,204 张缺陷的结构性解剖：为什么 58 门 + 470 Spec 仍挡不住漏网与 Youden J = 0
intent: 用 HEAD bcc8b1be 实测数据还原硬功夫、流程、改码思路与智能体质量四个断层的真实结构根因，厘清已做对资产与仍未根治的结构反转
---

# 本仓现状与 1,204 张缺陷的结构性解剖（HEAD `bcc8b1be`）

> 证据基线：2026-12-28 实盘只读检查（HEAD `bcc8b1be`）。所有计数均来自本仓脚本与文件实测，不混入推测。

## 一、核心方程反转：重 HOW 官僚，轻括号里的三件硬事

`mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/` 给出的核心方程是：

> **可靠系统 =（领域概念与 Schema + 公开 Seam 边界 + 硬不变量与不可糊弄的验收/Eval）+ AI 自治的局部实现与算法。**

对照本仓实盘，投入分布恰恰**前后倒挂**：

- **外侧（过程 HOW 簿记 + 事后白盒点补）极重**：
  - `checks/gates/` 满编 **58** 道门禁；
  - 核心流程与规则文档 9 份合计 **119,366 B**（`AGENTS.md` 7,978B、`docs/AGENTS.md` 6,019B、`docs/policy.md` 15,370B、`docs/testing.md` 10,574B、`docs/guides/dev-loop.md` 10,941B、`_backlog/README.md` 21,552B、`_backlog/AGENTS.md` 5,975B、`_backlog/methods/bug-fix.md` 24,152B、`notes/README.md` 16,805B）；
  - `.agents/skills/` 11 份开发 skill 合计 **57,307 B**；
  - `DOC_BYTE_BUDGETS` 52 项占 **401,271 / 425,152 B（94.4%）**，其中 **16 份文件有效留白 `< 40 B`**（来源 = [plane-c 审计](../../_archive/research/three-plane-prose-and-agent-control-hygiene/2026-12-27-plane-c-governance-docs-and-p7-audit.md)）；
  - `notes/implemented/` 活跃沉淀 **247** 篇（`notes/rejected/` 仅 **8** 篇）；
  - `tests/` 共 **470** 个 `*.spec.{ts,tsx}`、**133,759** 行测试代码，含 **4,518** 处 `BUG-NNN` 提及与 **1,753** 条标题带 `BUG-NNN` 的用例。
- **内侧（括号里三件硬事）存在结构缺口**：领域概念词表缺位、高频热区深模块 Seam 缺失、测试耦合 90.9% 源文件、唯一 LLM Judge（`quality-loop-verifier`）盲化活跑 `Youden J = 0.0000`、`cases.json` 偏重流程合规而不验产出物实质质量。

## 二、缺陷总盘与 2026-12-27 单日 74 缺陷解剖

### 2.1 90 天与 14 天逃逸审计（`pnpm audit:escape`）

- **90 天窗口**（`since=2026-09-30`）：**1,204** 张已修缺陷 / **2,477** 非 merge 提交 = **48.61 bugs/100 commits**（确定性轨道 **1,101 = 91.4%**，概率性轨道 **103 = 8.6%**）。
  - L1 冷账 `ledger.json` 共 7 个 epoch（`maxPrunedBugId = 1197`，`maxPrunedIssueDate = 2026-11-30`），L0 热池 `_backlog/_archive/fixed_bugs/` 留存 **60** 张（至 `BUG-1257`）。
  - 90 天 `CIRCUIT_BREAKER` 计 **304**（超阈值 `--max-circuit-breakers 213`），`recurrence-hotspots`（≥3 bugs/module）达 **247**。
- **14 天窗口**（`since=2026-12-15`）：**500** 张真已修 / **526** 非 merge 提交 = **95.06 bugs/100 commits**（确定性 **493 = 98.6%**，概率性 **7 = 1.4%**），其中 14 天多波次结构债 **96/99** 个模块。
- 注：审计口径按开卡日期计发现率（混合新注入与深挖存量），但**多波次跨日复发 + `FixBites`** 直接证明修法没有终结失败类。

| Class # | 失败类 | 90d 缺陷数 | 占比 |
|---:|---|---:|---:|
| 9 | Client UI / 浏览器 / 布局 | 355 | 29.5% |
| 1 | 纯逻辑 / 数据变换 | 192 | 15.9% |
| 12 | 文档 / 生成物 / 指针 | 164 | 13.6% |
| 8 | 子进程 / 沙箱 / 并发 | 152 | 12.6% |
| 13 | Agent 行为决策与 Judge 校准 | 91 | 7.6% |
| 6 | 会话 / 持久化 / 迁移 | 84 | 7.0% |
| 4 | 工具定义 (schema/args) | 62 | 5.1% |
| 10 | 配置 / profile / 组合 | 53 | 4.4% |
| 2 | 服务 / 注册表 / 生命周期 | 25 | 2.1% |
| 5 | 模型可见文本 / 回放 | 12 | 1.0% |
| 3 | 导出形态 / 包入口 | 11 | 0.9% |
| 11 | 性能敏感路径 | 2 | 0.2% |
| 7 | provider / adapter / 模型路由 | 1 | 0.1% |

### 2.2 90 天 Top 10 `CIRCUIT_BREAKER` 复发模块

| 模块 | 行数 | 导出数 | 波次(天) | FixBites | Bugs | 最新日期 |
|---|---:|---:|---:|---:|---:|---|
| `packages/company-pack/src/host/cultivation/cultivation.ts` | 1,676 | 5 | 19 | 0 | 50 | 2026-12-27 |
| `packages/company-pack/src/client/locales.ts` | 1,812 | 6 | 17 | 10 | 75 | 2026-12-27 |
| `packages/company-pack/src/client/index.ts` | 1,061 | 2 | 17 | 1 | 56 | 2026-12-27 |
| `packages/company-pack/src/index.ts` | 624 | — | 16 | 0 | 33 | 2026-12-21 |
| `packages/company-pack/src/client/tabs/AttentionTab.tsx` | — | — | 13 | 2 | 37 | 2026-12-27 |
| `packages/company-pack/src/client/ux/company-hq.tsx` | 1,063 | 14 | 12 | 5 | 82 | 2026-12-27 |
| `packages/company-pack/src/lib/presence/attention.ts` | 776 | 31 | 10 | 4 | 31 | 2026-12-27 |
| `packages/company-pack/src/host/fs/workspace-fence-rules.ts` | — | — | 10 | 0 | 23 | 2026-12-23 |
| `packages/company-pack/src/lib/docs/prd-check.ts` | — | — | 10 | 0 | 23 | 2026-12-24 |
| `packages/company-pack/src/lib/presence/presence.ts` | — | — | 10 | 0 | 23 | 2026-12-23 |

另：`packages/company-pack/src/client/ux/company-resources.tsx` 达 **1,658 行 / 29 导出 / 11 `useState` / 8 `useEffect`**（14d 内 14 缺陷、90d 内 28 缺陷），`company-hq.tsx` 仍残留 **10 `useState` / 8 `useEffect`**。

### 2.3 为什么 12-23 / 12-26 / 12-27 连续三波防线后，12-27 单日仍炸出 74 张？

在经历了 `pstack-04`（2026-12-23）、`pstack-05`（2026-12-26）、`02-deep-modules`（2026-12-26/27）之后，2026-12-27 单日 Round 2（`BUG-1184..1211`，28 张）与 Round 3（`BUG-1212..1257`，46 张：21 P1 + 25 P2）仍集中挖出 **74** 张缺陷。逐条归因 Round 3（见 [defect-tally](../../_archive/research/user-story-e2e-round3/2026-12-27-defect-tally.md)），**29/46 张（63%）** 反复撞在 **4 个缺失的深模块原语 / Seam** 上：

1. **缺 `BoundedResult<T>` 显式截断契约（6 张）**：`BUG-1217`、`BUG-1218`、`BUG-1220`、`BUG-1223`、`BUG-1248`、`BUG-1249`——重演历史 `BUG-320` 的“静默截断无 `capped`/边界”（**二轮勘误**：`Bounded<T>` 已存在于 `packages/company-pack/src/lib/shared/bounded.ts` 并受 R1 守卫，勿新建平行包装类型，详见 [二轮勘误](./2026-12-28-round2-primary-source-verification-and-corrections.md)）。
2. **缺 `Loadable<T>` / `AsyncProjection<T>` 首次加载态契约（4 张）**：`BUG-1212`、`BUG-1213`、`BUG-1235`、`BUG-1236`——在途/不可读与真“空/无值”混用同一个渲染分支，制造绝对空态假绿。
3. **缺统一 Client 读模型 / 投影 Seam（10 张）**：`BUG-1214`、`BUG-1215`、`BUG-1230`、`BUG-1242`、`BUG-1243`、`BUG-1244`、`BUG-1245`、`BUG-1246`、`BUG-1247`、`BUG-1256`——多个 UI 文件各自拼装 `presence` / `tree` / `stream` / `history` / `catalog`，导致同一份业务事实在不同面板口径打架。
4. **校验错误码/文案错复用与手写正则解析（9 张）**：`BUG-1221`、`BUG-1222`、`BUG-1224`、`BUG-1225`、`BUG-1226`、`BUG-1232`、`BUG-1233`、`BUG-1240`、`BUG-1250`——共享语义缺类型化错误枚举与唯一解析器。

## 三、四条结构性断层

### 3.1 硬功夫：God-File 并存浅层分散 + 测试石化反向激励

- `packages/company-pack/src/` 共 **306** 个源码文件、**71,150** 行，巨型混责文件（`cultivation.ts` 1,676L、`company-resources.tsx` 1,658L、`company-hq.tsx` 1,063L、`client/index.ts` 1,061L）与分散在多处的浅层状态拼装并存。
- 据 [02 基线实测](../../_archive/research/deep-modules-and-layout-harvest/2026-12-26-repo-baseline-and-import-graph.md)：**955 条 `test → src` 直引触达 241/265 源文件（90.9%）**——测试表面贴着实现文件铺开，而不是收束在少量公开 Seam 上。
- **反向激励闭环**：`tests/support/bug-coverage-baseline.json`（`newBugSince: 2026-11-15`，标题带 `BUG-NNN` 具名守卫只升不降）叠加逐文件 `checks/lib/coverage-baseline.json`，在实践中鼓励“局部打补丁 + 叠加新的 `BUG-NNN` 浅测”，却给“合并深模块 + 删除被覆盖的旧浅测（Replace, don't layer）”制造了极高阻力。
- [hotspot-architecture-scan](../../_archive/research/deep-modules-and-layout-harvest/2026-12-26-hotspot-architecture-scan.md) 找出的 6 个深化/删除候选中，迄今仅最便宜的删除 `C2`（五只旧页签）落地，其余 `H1`（7 处 Cordis 工具守卫装配 seam）、`H2`（旧 workspace 文件账本状态机）、`C1`（三套待办历史扫描）、`C3`（两套资源页签刷新状态机）、`H3`（账本写后派生链 owner）均未实施。

### 3.2 流程：50% 门禁管元治理 + 上下文压力倒挂

逐个盘点 `checks/gates/` 全部 **58** 道门禁的治理对象：

| 门禁类别 | 数量 | 占比 | 代表门禁 |
|---|---:|---:|---|
| Backlog & Notes 流程簿记 | 7 | 12.1% | `backlog-liveness`、`fix-evidence`、`notes-archive-seal`、`notes-format`、`notes-supersession`、`notes-tree`、`proposals` |
| Docs & Links 文档指针 | 8 | 13.8% | `bare-path`、`command-refs`、`doc-budget`、`doc-taxonomy`、`link-debt`、`md-links`、`md-utf8`、`nav-count-claims` |
| 脚本 / 测试 / 仓元数据与卫生 | 14 | 24.1% | `base-clean`、`gate-wiring`、`gitignore-shape`、`guard-red-record`、`layout-block`、`naming-contract`、`retired-path`、`script-index`、`script-triggers`、`security-scan`、`spec-duplicates`、`tests-literals`、`tracked-portability`、`tracked-secrets` |
| **小计：仓内元治理 / 文档 / 簿记** | **29** | **50.0%** | — |
| Pack / Preset / Content 契约 | 16 | 27.6% | `company-skeleton`、`content-manifest`、`content-single-home`、`delivery-mode-sources`、`generic-clean`、`handbook-budget`、`ledger-participation`、`method-contract`、`pack-content-paths`、`pack-shape`、`preset-required-config`、`preset-row-deps`、`presets`、`product-type-sources`、`roster-consistency`、`seed-integrity` |
| Vendor / Release / Parity | 6 | 10.3% | `dev-product-parity`、`dist-freshness`、`dist-manual`、`release-ready`、`shipped-links`、`vendor-pin` |
| **产品运行态代码架构 / UI / 回放鲜度** | **7** | **12.1%** | `client-halves`、`company-root-carriers`、`cordis-health`、`replay-scene-liveness`、`src-layering`、`surface-coverage`、`ui-expected-freshness` |

- **上下文压力倒挂**：实现态 Agent 必须背负近 120 KB 核心流程文档 + 57 KB 仓内 skills + 94.4% 满载的 `docs/`（`client-ui.md` 1B、`host-and-lib.md` 1B、`data-model.md` 4B、`testing.md` 8B 余量）与高频事务税（例如 12-27 提交史显示连续出现 `_dist/安装手册.md` 刷新与 6 步翻卡/归档提交）；而上下文压力最小的审查态却**不存在 `CODING_STANDARDS.md`**，也未建立独立的 Fowler 12 坏味道 Standards 轴（现行 `interrogate` 盲审偏重遗漏与流程合规，不系统阻断 `Divergent Change` / `Shotgun Surgery` / `Primitive Obsession`）。
- **术语层缺失**：[docs/reference/glossary.md](../../../docs/reference/glossary.md) 仅 20 行“本项目 ↔ DSH 官方 ↔ vendor 路径”映射，缺乏零实现细节的业务领域词表，导致 `attention/completion/pending`、`seat/presence/delegation`、`loaded/empty/truncated` 等高频词反复失焦。
- **全局 Matt Skills 失联**：全局已安装约 27 个 Matt Pocock 工程/文档 skills（`grilling`、`domain-modeling`、`prototype`、`codebase-design`、`tdd`、`diagnosing-bugs`、`code-review`、`retro`、`writing-for-agents` 等），却未与本仓 11 个 `.agents/skills/` 划清边界与路由。

### 3.3 下笔改代码思路：事后捕虫替代事前契约

- **失败路径 User Stories 后置**：本仓大量异常态/边界态/截断态是在代码写完后的 8 轮 Bug Hunt + 3 轮 User-Story E2E 中才被补写出来，而非在写第一行代码前作为 What 契约和可二元判定验收锁死。
- **补丁优先引爆 FixBites**：同一模块出现明显修复回咬——如 `BUG-1204 → BUG-1220`（缺料恢复卡仍读 240 行预览）、`BUG-1206 → BUG-1225`（修全员五人/六人后漏匹配其他历史写法）、`BUG-1194 → BUG-1214`（multi-node 无 self 席位仍回落 primaryId）。`14d` 内 `company-hq.tsx` 有 **5** 次 FixBites、`locales.ts` 90d 内有 **10** 次、`attention.ts` 有 **4** 次。
- **缺少前置 `Design-It-Twice` 与后置 `retro`**：高杠杆核心接口缺少防锚定多方案发散；坎坷会话结束后缺乏向人类提议环境/检查/标准改进（而非给代码打补丁）的轻量 `retro` 闭环。

### 3.4 智能体质量思路：流程合规考卷 + 爆红的唯一 LLM Judge

- **提示词与手册体量庞大**：`packages/company-pack/presets/` + `packages/company-pack/content/` 共 **393,805 B（~394 KB）**，其中 11 份 `agent.cordis.yml` 占 **125,675 B**（`vp-eng` 20,265B / `ceo` 19,261B / `cmo` 16,624B / `vp-sales` 16,343B / `cfo` 14,504B / `coo` 14,476B），大量过程 HOW 散文微操模型。
- **最硬一手证据 —— 唯一 LLM Judge 实测 `Youden J = 0.0000`**：
  - `runtime/reports/eval/2026-12-28-post-gap-verifier-live.json`（盲化去引导语之后最新 `deepseek-chat` 活跑，`orderSwap: true`，`pack_git_sha: 0e52e093`，`readEvidenceViolations: 0`）：
    - `decision: "REJECT_FALLBACK_HUMAN_OR_CODE"`（`qualified: false`）；
    - **`TPR = 1.0000`（9/9 坏稿拦住），`TNR = 0.0000`（9/9 合规好稿全部误杀，FP=9、TN=0），`Youden J = 0.0000`**；
    - `unverifiedCount = 1/18`，`positionFlipRate = 0.0556`（1/18）；
    - 例如 `cal-good-03`/`07` 均被 `SA-P06`/`SA-P07` 判出 blocker 并直接输出 `## Verdict: fail`。
  - 这意味着本仓辛辛苦苦建成的校准统计尺子**成功证明了当前唯一的 LLM Verifier 根本分不清好稿与坏稿**（与 12-24 盲化前失效的旧 `J=1.0` 形成鲜明对照）。
- **行为评测语料重流程合规、轻业务实质与覆盖盲区**：
  - `snapshots/corpora/company-behavior-cases/cases.json` 共 **20** 题（14 Regression / 6 Capability），按 preset 分布：`ceo` 10、`cfo` 3、`vp-eng` 2、`vp-sales` 2、`coo` 2、`worker-researcher` 1——**`cmo`、`quality-loop-producer`、`worker`、`worker-orchestrator` 目标 preset 覆盖为 0**。
  - `goldFixture` 示例仅 1 行 `# MRD\nTarget segment & value prop.\n` 即得满分，判据高度集中于文件落点、角色轨迹、`Mb=0` 与 Minefield，几乎不评估产出物的业务实质质量；且缺少真实 `/feedback` 线上失败轨迹回流。
  - 旗舰题 `ceo-product-def-two-piece` 单轮耗时约 **14 分钟、416,976 tokens** 且未收齐 `repeat=3`（来源 = [L4 基线 Note](../../../notes/implemented/testing/2026-12-23-l4-behavior-eval-decontamination-and-baseline.md)），同时缺少秒级、SDK 风格具名 LLM Seam 的原子能力回归评测层。
  - 同期 `runtime/reports/eval/2026-12-27-post-gap-live-extra.json` 显示 `cfo-signoff-threshold-escalate` 与 `cfo-signoff-threshold-short` 曾 `0/3`（总均分 0.3333），修齐草稿/规则后 `2026-12-28-post-gap-cfo-sales-live.json` 虽达 `3/3` 全绿（9/9），但饱和小样本 `overallCi95` 仍宽达 `[0.7009, 1.0000]`。

## 四、已做对、必须保住的底座（不倒洗澡水）

本仓并非“一无是处”，以下资产在方向与质量上已对齐甚至强于 `06` 包，后续换挡须完整保留：

1. `vendor/dsh/` 零字节改动 P0 铁律（[docs/policy.md](../../../docs/policy.md)）与 `vendor-pin` 硬闸。
2. `checks/gates/src-layering.ts` 层方向与 client 7 域 0 跨域 / 0 环强门禁。
3. `checks/lib/company-static-audit.ts` R1–R5 静态审计（`src/` 静默与未过滤 `catch` 已归零）。
4. 极克制的 Mock 纪律：470 个 spec 中仅 **3** 个文件含 `vi.mock`（32 个含 `vi.spyOn`）。
5. DSH 原生测试底座梯队：`SlotTestRuntime`、whole-client 真装配、真 `SessionStore` v4 zstd 持久化、5 场景 keyless replay（[tests/failure-classes.md](../../../tests/failure-classes.md)）。
6. `checks/gates/handbook-budget.ts` 消费零 vendor 单源纯模块 `packages/company-pack/src/lib/prompt/host-prompt-text.ts`。
7. 确定性维护杠杆脚本：`pnpm backlog:close`、`pnpm notes:archive`、`pnpm notes:for-diff`。
8. 不可跳过的独立只读 `interrogate` 盲审与 `fix-evidence` 可执行红→绿证据链。
