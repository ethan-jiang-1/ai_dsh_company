# snapshots/ —— 合成回放 fixture（产品仓）

> 2026-10-25：产品仓不再保存真实部署证据（真实 snapshots 已移私有归档，不进本仓历史）；只保留
> **合成、keyless** 的回放场景、一份 UI 金样与**认证档答卷归档**（真模型、合成任务），用于
> `replay-smoke` / `ui-scene-smoke` / `entry-probe-smoke` 与快照门禁。
> 场景不含任何客户、动议、会话或交付物数据。

## 场景

| 场景 | 现有资产与证明范围 | 消费入口 |
|---|---|---|
| [replay/foundation-workspace](replay/foundation-workspace/) | authored 文件工具回放：`workspace.before → expected` 完整树、`.v4.jsonl` + sidecars；无公司事实 | [replay-smoke](../checks/lanes/replay.e2e.mjs) |
| [replay/company-handbook-smoke](replay/company-handbook-smoke/) | authored 公司包回放：真实挂载 `dsh-company-pack` + `ceo` 预设与公司手册注入面（full 档会话+sidecar 零 diff）；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.mjs) + [replay-fixture-freshness](../checks/gates/replay-fixture-freshness.mjs) |
| [replay/company-vp-eng-prd-gate](replay/company-vp-eng-prd-gate/) | authored 公司包回放：`vp-eng` 预设 + 手册注入 + 真实 `prd-gate` pre-execute 拒绝（MR-999 断链）+ 独立 `workspace.expected/` 文件树 oracle；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.mjs) + [replay-fixture-freshness](../checks/gates/replay-fixture-freshness.mjs) |
| [replay/company-cfo-signoff-surface](replay/company-cfo-signoff-surface/) | authored 公司包回放：`cfo` 预设 + 手册注入 + `request_signoff`/`present` 工具 schema sidecar 钉死；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.mjs) + [replay-fixture-freshness](../checks/gates/replay-fixture-freshness.mjs) |
| [replay/company-support-isolation](replay/company-support-isolation/) | authored support 隔离回放：`worker-researcher` 仅委派短注、零公司手册注入、无 `write`/`edit`/`subagent` 工具面；无客户事实 | [replay-smoke](../checks/lanes/replay.e2e.mjs) + [replay-fixture-freshness](../checks/gates/replay-fixture-freshness.mjs) |
| [visual/company-shell](visual/company-shell/) | UI 金样：隔离空壳（无会话；默认 workspace 指向隔离公司盘）下公司页签（数以 [ui-expected-freshness](../checks/gates/ui-expected-freshness.mjs) 输出为准）的归一化可见文本；断言外壳与空态，不覆盖会话数据面 | [ui-scene-smoke](../checks/lanes/ui-scene.entry.mjs)（`--isolated --expected`）+ [ui-expected-freshness](../checks/gates/ui-expected-freshness.mjs) |
| [probes/entry-probe](probes/entry-probe/) | 认证档答卷归档：真模型对入口链 13 题的逐题答案 + 来源哈希（合成任务；无部署/客户数据） | [entry-probe-smoke](../checks/lanes/entry-probe.entry.mjs)（真模型，按日期追加） |
| [probes/human-loop-e2e](probes/human-loop-e2e/) | 真浏览器回执截图：补料/建议/规矩缺口→裁决→回流三相的人机回路现场（合成任务；无客户数据） | [human-loop-e2e-smoke](../checks/lanes/human-loop-e2e.entry.mjs)（真模型+浏览器，按日期追加） |
| [corpora/company-behavior-cases](corpora/company-behavior-cases/) | 脱敏合成行为题集（Regression 13 题 + Capability 5 题 + 4 组 1998 蜕变等价改写对，含独立 `before/` 快照，无客户/真实部署数据） | [behavior-eval-corpus](../tools/lib/eval/behavior-eval-corpus.mjs) + [behavior-eval](../checks/lanes/behavior-eval.entry.mjs) |
| [corpora/quality-loop-verifier-calibration](corpora/quality-loop-verifier-calibration/) | 合成 `quality-loop-verifier` 校准集（9 份合规好稿 + 9 份埋入真实缺陷坏稿，覆盖 SA/VV 检查项；无客户数据） | [verifier-calibration](../tools/lib/eval/verifier-calibration.mjs) + [verifier-calibration-audit](../checks/audit/verifier-calibration-audit.mjs) |

## 规则

- **来源性质**：本场景的 `workspace.expected/` 是 authored fixture，**不是独立 oracle**；每个场景必须在其 `snapshot.yml` 或 README 声明来源性质。

- 新场景必须**合成/脱敏**：真实部署证据不进产品仓，也不进 git 历史。
- `snapshot.yml` 的 `replayEligible` 三态与「资格理由（日期）」由 `replay-scene-liveness` 门禁查。
- 体积、索引与注入面由 `snapshots-budget` / `snapshot-index` / `replay-fixture-freshness` 守；UI 金样与注册面一致由 `ui-expected-freshness` 守。
- UI 金样的唯一更新入口 = `node checks/lanes/ui-scene.entry.mjs --isolated --refresh-expected`（手改金样 = 让回归网失真）。
- UI 金样的隔离场景预置 `home/storages/workspace.json`（`defaultWorkspaceId` → 公司盘）+ pack 骨架 + 空成品索引/records；**不读用户 OS Documents 下的默认 workspace**。
- 证据的现行家 = 部署仓/run bundle（`runtime/backups/` 只作本机迁移副本，不进 git）。
- **收敛证据不落这里**（2026-10-30 起）：journal 副本随交付物进 `deliverables-archive/<目录>/journal/`；
  `converge` 不再写 `snapshots/archive`。本目录只收合成场景。
