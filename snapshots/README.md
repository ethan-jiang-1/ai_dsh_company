# snapshots/ —— 冻结测试资产（产品仓）

> **定位（2026-11-30 正名）**：本目录是 tracked、有预算、有索引的**冻结附件区**，不是 vendor/dsh 意义上的
> `snapshots/`——[那边](../vendor/dsh/snapshots/AGENTS.md)只收「会话 JSONL 既是回放输入又是期望输出」的场景，
> 非会话驱动的期望输出归 owner-local（vendor 自己放 `apps/web/tests/expected/`），证据归档不进树。本仓把五类**合成、无客户数据**的冻结资产
> 集中到一棵树下，为的是让 `replay-scene-liveness`（体积 2M / 索引目录→表行 / 新鲜度）有唯一的守卫对象。
> 2026-10-25 起真实部署证据不进产品仓、不进 git 历史；场景不含任何客户、动议、会话或交付物数据。

## 五类资产（目录名 = 证据性质）

| 类 | 是什么 | 与 vendor `snapshots/` 的关系 | 守卫 |
|---|---|---|---|
| `replay/` | **DSH 快照**：`session.v4.jsonl` 既是 `dsh-llm-replay` 的回放输入、又是归一化比对的期望输出；sidecar 钉死组装转录（系统提示 + 工具表） | ✅ 同一概念；直接 import vendor `dsh-session-snapshot` 的 normalize / identity / session-files | `replay-scene-liveness`（声明↔磁盘 + 注入面）+ `replay-smoke`（真重放，手动第三档） |
| `visual/` | **UI 金样**：隔离空壳的归一化可见文本，无会话、零模型 | ⚠ vendor 归 owner-local `apps/web/tests/expected/`；本仓无 `apps/web` 且需真浏览器 + 真 web app，故留此 | `ui-expected-freshness`（静态）+ `ui-scene-smoke --isolated --expected`（真页面） |
| `probes/` | **证据归档**：真模型跑合成任务后的答卷 / 截图，按日期追加、不改写 | ❌ vendor 明确不放（证据进 Note / PR）；本仓 Note 有字节预算放不下全文，故留此作 tracked 附件 | `replay-scene-liveness` |
| `corpora/` | **评估语料**：eval lane 的合成输入 fixture（行为题集 / verifier 金标集） | ❌ vendor 无此概念（归 `tests/fixtures/`）；因与 `replay/` 隔离且同受体积守卫而落此 | 各自 loader 的 shape spec（题量 / 分层 / 零喂答案）+ `replay-scene-liveness` |
| `receipts/` | **收尾收据**：轮次/发布/演练的叙事证据（2026-11-30 从 notes 归档层迁来） | ❌ vendor 无收据层（证据归 commit/PR）；本仓留作可复核附件，只读不改写 | `replay-scene-liveness`；**不进 `notes/`**（Note 只收决定） |

- `archive/` 已退役（2026-10-30）：收敛证据改随 `deliverables-archive/<目录>/journal/`；仅在 `SNAPSHOT_KINDS` 留名给
  `convergenceSlices` 记账，不再新建。
- ⚠ **`snapshots/probes/`（探针产物）与顶层 [`probes/`](../probes/)（探针脚本）同名异义**——读路径先看第一段。

## 场景索引

[`replay-scene-liveness`](../checks/gates/replay-scene-liveness.ts) 门禁：盘上每个 `<kind>/<name>/` 目录必须在本表有 `(kind/name/)` 链接；
新增**场景**同 diff 补行（`probes/` 下的日期子目录不算场景，不补行）。

| 场景 | 现有资产与证明范围 | 消费入口 |
|---|---|---|
| [replay/foundation-workspace](replay/foundation-workspace/) | authored 文件工具回放：`workspace.before → expected` 完整树、`.v4.jsonl` + sidecars；无公司事实 | [replay-smoke](../checks/lanes/replay.e2e.ts) |
| [replay/company-handbook-smoke](replay/company-handbook-smoke/) | authored 公司包回放：真实挂载 `dsh-company-pack` + `ceo` 预设与公司手册注入面（full 档会话+sidecar 零 diff）；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.ts) + [replay-scene-liveness](../checks/gates/replay-scene-liveness.ts) |
| [replay/company-vp-eng-prd-gate](replay/company-vp-eng-prd-gate/) | authored 公司包回放：`vp-eng` 预设 + 手册注入 + 真实 `prd-gate` pre-execute 拒绝（MR-999 断链）+ 独立 `workspace.expected/` 文件树 oracle；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.ts) + [replay-scene-liveness](../checks/gates/replay-scene-liveness.ts) |
| [replay/company-cfo-signoff-surface](replay/company-cfo-signoff-surface/) | authored 公司包回放：`cfo` 预设 + 手册注入 + `request_signoff`/`present` 工具 schema sidecar 钉死；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.ts) + [replay-scene-liveness](../checks/gates/replay-scene-liveness.ts) |
| [replay/company-support-isolation](replay/company-support-isolation/) | authored support 隔离回放：`worker-researcher` 仅委派短注、零公司手册注入、无 `write`/`edit`/`subagent` 工具面；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.ts) + [replay-scene-liveness](../checks/gates/replay-scene-liveness.ts) |
| [visual/company-shell](visual/company-shell/) | UI 金样：隔离空壳（无会话；默认 workspace 指向隔离公司盘）下公司页签（数以 [ui-expected-freshness](../checks/gates/ui-expected-freshness.ts) 输出为准）的归一化可见文本；断言外壳与空态，不覆盖会话数据面 | [ui-scene-smoke](../checks/lanes/ui-scene.entry.ts)（`--isolated --expected`）+ [ui-expected-freshness](../checks/gates/ui-expected-freshness.ts) |
| [probes/entry-probe](probes/entry-probe/) | 认证档答卷归档：真模型对入口链 13 题的逐题答案 + 来源哈希（合成任务；无部署/客户数据） | [entry-probe-smoke](../checks/lanes/entry-probe.entry.ts)（真模型，按日期追加） |
| [probes/human-loop-e2e](probes/human-loop-e2e/) | 真浏览器回执截图：补料/建议/规矩缺口→裁决→回流三相的人机回路现场（合成任务；无客户数据） | [human-loop-e2e-smoke](../checks/lanes/human-loop-e2e.entry.ts)（真模型+浏览器，按日期追加） |
| [corpora/company-behavior-cases](corpora/company-behavior-cases/) | 脱敏合成行为题集（Regression 14 题 + Capability 6 题 + 4 组 1998 蜕变等价改写对，含独立 `before/` 快照，无客户/真实部署数据） | [behavior-eval-corpus](../tools/lib/eval/behavior-eval-corpus.ts) + [behavior-eval](../checks/lanes/behavior-eval.entry.ts) |
| [corpora/quality-loop-verifier-calibration](corpora/quality-loop-verifier-calibration/) | 合成 `quality-loop-verifier` 校准集（9 份合规好稿 + 9 份埋入真实缺陷坏稿，覆盖 SA/VV 检查项；无客户数据） | [verifier-calibration](../tools/lib/eval/verifier-calibration.ts) + [verifier-calibration-audit](../checks/audit/verifier-calibration-audit.ts) |

## replay/ 与 vendor/dsh 的四处有意识分叉

vendor 的 manifest 是封闭 schema（[`manifest.ts`](../vendor/dsh/packages/test-support/session-snapshot/src/manifest.ts) 的
`exactKeys` 拒未知字段），本仓**不**走 vendor 的 `parseSnapshotManifest` / `defineXxxSnapshotSuite`（后者 import vitest；
manifest 读入还要额外认本仓的 `replayEligible`/`agentPreset` 等字段）。但 sidecar 格式不复制：
[`replay.e2e.ts`](../checks/lanes/replay.e2e.ts) 直接 import vendor `suite.ts` 的
`formatSystemPromptSnapshot` / `formatToolSchemasSnapshot`（[决定](../notes/implemented/testing/2026-12-24-replay-sidecars-use-vendor-formatters.md)）。剩余分叉是取舍不是漂移——改前先读：

| 分叉 | vendor | 本仓 | 为什么 |
|---|---|---|---|
| 布局 | `session*.jsonl`、patch、sidecar 与 `snapshot.yml` 同层 | 多一层 `replay/`（+ `replay/raw/` 原始录制，仅 `foundation-workspace` 入库） | 与 `workspace.before/`、`workspace.expected/` 并列时不混 |
| manifest 字段 | 封闭 14 字段 | 加 `agentPreset` / `replayJudges` / `replayEligible` + 「# 资格理由（日期）」注释 | vendor 的 lane 在 CI 跑；本仓 replay 是手动第三档——「还能跑吗」必须是带日期的声明，`replay-scene-liveness` 才能守 |
| workspace 种子 | `workspace/` 目录拷入 | `workspace.before/` → 比对 `workspace.expected/`（manifest 显式路径） | 独立 oracle 与回放输入并列审阅；`--refresh` 永不重写 oracle |
| 新鲜度 | 跑 lane 即知 | `replay-scene-liveness` 静态比「录制注入手册 vs 现行手册」 | 2026-10-20 纯 docs 提交改手册打红 full 档，pre-push 不跑 replay——需要秒级静态门 |

## 规则

- **来源性质**：`replay/` 场景的 `workspace.expected/` 是 authored fixture，**不是独立 oracle**；每个场景必须在其
  `snapshot.yml` 或 README 声明来源性质。
- 新场景必须**合成 / 脱敏**：真实部署证据不进产品仓，也不进 git 历史。
- `snapshot.yml` 的 `replayEligible` 三态（runnable / archived / baseline）与「资格理由（日期）」由 `replay-scene-liveness` 查；
  资格是判断、判断会过期——**无日期 = 红**；翻 `archived` 必须带当日理由。
- 体积、索引与注入面由 `replay-scene-liveness` 守；UI 金样与注册面一致由
  `ui-expected-freshness` 守。
- UI 金样的唯一更新入口 = `tsx checks/lanes/ui-scene.entry.ts --isolated --refresh-expected`（手改金样 = 让回归网失真）；
  隔离场景预置 `home/storages/workspace.json`（`defaultWorkspaceId` → 公司盘）+ pack 骨架 + 空成品索引 / records，
  **不读用户 OS Documents 下的默认 workspace**。
- `probes/` 按日期追加子目录、**不改写**旧目录（录制 / 归档时点原文按政策不追改）；消费它的 Note 在同 diff 指向新目录。
- 证据的现行家 = 部署仓 / run bundle（`runtime/backups/` 只作本机迁移副本，不进 git）。
- **收敛证据不落这里**（2026-10-30 起）：journal 副本随交付物进 `deliverables-archive/<目录>/journal/`；
  `converge` 不再写 `snapshots/archive`。
