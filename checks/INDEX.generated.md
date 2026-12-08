# 公开入口库存（生成物，勿手改）

> 生成：`node tools/repo/checks-index.mjs --write`；门禁 `script-index` 校验新鲜度。
> 触发条件/成本/状态唯一源 = 各脚本头注；本文件只回答“有哪些公开入口、在哪”。

## 冒烟 / 真实入口（checks/lanes/，22 = 20 assets + 2 runners）

[attention-e2e.entry](lanes/attention-e2e.entry.ts) · [behavior-eval.entry](lanes/behavior-eval.entry.ts)
[channel-matrix.entry](lanes/channel-matrix.entry.ts) · [client-load.entry](lanes/client-load.entry.ts)
[company-entry.entry](lanes/company-entry.entry.ts)
[company-root-process.e2e](lanes/company-root-process.e2e.ts) · [delegation.entry](lanes/delegation.entry.ts)
[entry-probe.entry](lanes/entry-probe.entry.ts) · [fast-lane](lanes/fast-lane.ts)
[generative.e2e](lanes/generative.e2e.ts) · [human-loop-e2e.entry](lanes/human-loop-e2e.entry.ts)
[install-lifecycle.entry](lanes/install-lifecycle.entry.ts)
[isolation-matrix.entry](lanes/isolation-matrix.entry.ts) · [keyless-lane](lanes/keyless-lane.ts)
[present-catalog.e2e](lanes/present-catalog.e2e.ts) · [preset.entry](lanes/preset.entry.ts)
[probe.entry](lanes/probe.entry.ts) · [release.entry](lanes/release.entry.ts)
[replay.e2e](lanes/replay.e2e.ts) · [snapshot-motion.e2e](lanes/snapshot-motion.e2e.ts)
[ui-scene.entry](lanes/ui-scene.entry.ts) · [workflow-contract.e2e](lanes/workflow-contract.e2e.ts)

## 盘面审计（checks/audit/，12）

[authorship-audit](audit/authorship-audit.ts) · [company-static-audit](audit/company-static-audit.ts)
[coverage-ratchet](audit/coverage-ratchet.ts) · [deliverables-check](audit/deliverables-check.ts)
[escape-rate-audit](audit/escape-rate-audit.ts) · [journal-audit](audit/journal-audit.ts)
[oxlint-check](audit/oxlint-check.ts) · [quality-loop-audit](audit/quality-loop-audit.ts)
[refactor-drift-audit](audit/refactor-drift-audit.ts) · [surface-matrix-audit](audit/surface-matrix-audit.ts)
[tool-usage-audit](audit/tool-usage-audit.ts)
[verifier-calibration-audit](audit/verifier-calibration-audit.ts)

## 窄机制与视觉探针（probes/，6 = 6 probes）

### analyze（5）

[ask-latency-probe](../probes/analyze/ask-latency-probe.mjs)
[diagnose-probe](../probes/analyze/diagnose-probe.mjs)
[explore-evidence-probe](../probes/analyze/explore-evidence-probe.mjs)
[notes-audit-probe](../probes/analyze/notes-audit-probe.mjs)
[orient-probe](../probes/analyze/orient-probe.mjs)

### browser-visual（1）

[cdp-probe](../probes/browser-visual/cdp-probe.mjs)

## 维护工具（tools/，25 = 24 tools + 1 query）

### dev/（9）

[build-client](../tools/dev/build-client.mjs) · [bundle-init](../tools/dev/bundle-init.mjs)
[company](../tools/dev/company.mjs) · [hooks-install](../tools/dev/hooks-install.mjs)
[methods-init](../tools/dev/methods-init.mjs) · [rehearsal-init](../tools/dev/rehearsal-init.mjs)
[setup](../tools/dev/setup.mjs) · [window](../tools/dev/window.mjs)
[workspace-git-root](../tools/dev/workspace-git-root.mjs)

### release/（4）

[export-dist](../tools/release/export-dist.mjs) · [market-index](../tools/release/market-index.mjs)
[release](../tools/release/release.mjs) · [shipped-shape](../tools/release/shipped-shape.mjs)

### repo/（12）

[bug-coverage](../tools/repo/bug-coverage.mjs) · [checks-index](../tools/repo/checks-index.mjs)
[converge](../tools/repo/converge.mjs) · [deliverables-index](../tools/repo/deliverables-index.mjs)
[feedback-trace-export](../tools/repo/feedback-trace-export.mjs)
[gen-catalog](../tools/repo/gen-catalog.mjs) · [notes-seal](../tools/repo/notes-seal.mjs)
[prune-runtime](../tools/repo/prune-runtime.mjs) · [snapshot-motion](../tools/repo/snapshot-motion.mjs)
[snapshot-path](../tools/repo/snapshot-path.mjs) · [sync-dsh](../tools/repo/sync-dsh.mjs)
[test-census](../tools/repo/test-census.mjs)

## 结构门禁（checks/gates/，72 个模块）

清单唯一源 = 目录本身；装配 = [run-gates](run-gates.ts)，接线一致性由 `gate-wiring` 门禁强制。
