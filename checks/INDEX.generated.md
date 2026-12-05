# 公开入口库存（生成物，勿手改）

> 生成：`node tools/repo/checks-index.mjs --write`；门禁 `script-index` 校验新鲜度。
> 触发条件/成本/状态唯一源 = 各脚本头注；本文件只回答“有哪些公开入口、在哪”。

## 冒烟 / 真实入口（checks/lanes/，22 = 20 assets + 2 runners）

[attention-e2e.entry](lanes/attention-e2e.entry.mjs) · [behavior-eval.entry](lanes/behavior-eval.entry.mjs)
[channel-matrix.entry](lanes/channel-matrix.entry.mjs) · [client-load.entry](lanes/client-load.entry.mjs)
[company-entry.entry](lanes/company-entry.entry.mjs)
[company-root-process.e2e](lanes/company-root-process.e2e.mjs)
[delegation.entry](lanes/delegation.entry.mjs) · [entry-probe.entry](lanes/entry-probe.entry.mjs)
[fast-lane](lanes/fast-lane.mjs) · [generative.e2e](lanes/generative.e2e.mjs)
[human-loop-e2e.entry](lanes/human-loop-e2e.entry.mjs)
[install-lifecycle.entry](lanes/install-lifecycle.entry.mjs)
[isolation-matrix.entry](lanes/isolation-matrix.entry.mjs) · [keyless-lane](lanes/keyless-lane.mjs)
[present-catalog.e2e](lanes/present-catalog.e2e.mjs) · [preset.entry](lanes/preset.entry.mjs)
[probe.entry](lanes/probe.entry.mjs) · [release.entry](lanes/release.entry.mjs)
[replay.e2e](lanes/replay.e2e.mjs) · [snapshot-motion.e2e](lanes/snapshot-motion.e2e.mjs)
[ui-scene.entry](lanes/ui-scene.entry.mjs) · [workflow-contract.e2e](lanes/workflow-contract.e2e.mjs)

## 盘面审计（checks/audit/，11）

[authorship-audit](audit/authorship-audit.mjs) · [company-static-audit](audit/company-static-audit.mjs)
[coverage-ratchet](audit/coverage-ratchet.mjs) · [deliverables-check](audit/deliverables-check.mjs)
[escape-rate-audit](audit/escape-rate-audit.mjs) · [journal-audit](audit/journal-audit.mjs)
[quality-loop-audit](audit/quality-loop-audit.mjs) · [refactor-drift-audit](audit/refactor-drift-audit.mjs)
[surface-matrix-audit](audit/surface-matrix-audit.mjs) · [tool-usage-audit](audit/tool-usage-audit.mjs)
[verifier-calibration-audit](audit/verifier-calibration-audit.mjs)

## 窄机制与视觉探针（probes/，6 = 6 probes）

### analyze（5）

[ask-latency-probe](../probes/analyze/ask-latency-probe.mjs)
[diagnose-probe](../probes/analyze/diagnose-probe.mjs)
[explore-evidence-probe](../probes/analyze/explore-evidence-probe.mjs)
[notes-audit-probe](../probes/analyze/notes-audit-probe.mjs)
[orient-probe](../probes/analyze/orient-probe.mjs)

### browser-visual（1）

[cdp-probe](../probes/browser-visual/cdp-probe.mjs)

## 维护工具（tools/，26 = 24 tools + 1 runner + 1 query）

### dev/（9）

[build-client](../tools/dev/build-client.mjs) · [bundle-init](../tools/dev/bundle-init.mjs)
[company](../tools/dev/company.mjs) · [hooks-install](../tools/dev/hooks-install.mjs)
[methods-init](../tools/dev/methods-init.mjs) · [rehearsal-init](../tools/dev/rehearsal-init.mjs)
[setup](../tools/dev/setup.mjs) · [window](../tools/dev/window.mjs)
[workspace-git-root](../tools/dev/workspace-git-root.mjs)

### release/（4）

[export-dist](../tools/release/export-dist.mjs) · [market-index](../tools/release/market-index.mjs)
[release](../tools/release/release.mjs) · [shipped-shape](../tools/release/shipped-shape.mjs)

### repo/（13）

[bug-coverage](../tools/repo/bug-coverage.mjs) · [checks-index](../tools/repo/checks-index.mjs)
[converge](../tools/repo/converge.mjs) · [deliverables-index](../tools/repo/deliverables-index.mjs)
[feedback-trace-export](../tools/repo/feedback-trace-export.mjs)
[gen-catalog](../tools/repo/gen-catalog.mjs) · [notes-seal](../tools/repo/notes-seal.mjs)
[prune-runtime](../tools/repo/prune-runtime.mjs) · [run-check-tests](../tools/repo/run-check-tests.mjs)
[snapshot-motion](../tools/repo/snapshot-motion.mjs) · [snapshot-path](../tools/repo/snapshot-path.mjs)
[sync-dsh](../tools/repo/sync-dsh.mjs) · [test-census](../tools/repo/test-census.mjs)

## 结构门禁（checks/gates/，72 个模块）

清单唯一源 = 目录本身；装配 = [run-gates](run-gates.mjs)，接线一致性由 `gate-wiring` 门禁强制。
