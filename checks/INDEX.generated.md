# 公开入口库存（生成物，勿手改）

> 生成：`pnpm exec tsx tools/repo/checks-index.ts --write`；门禁 `script-index` 校验新鲜度。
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

## 盘面审计（checks/audit/，13）

[authorship-audit](audit/authorship-audit.ts) · [company-static-audit](audit/company-static-audit.ts)
[coverage-ratchet](audit/coverage-ratchet.ts) · [deliverables-check](audit/deliverables-check.ts)
[escape-rate-audit](audit/escape-rate-audit.ts) · [flake-audit](audit/flake-audit.ts)
[journal-audit](audit/journal-audit.ts) · [oxlint-check](audit/oxlint-check.ts)
[quality-loop-audit](audit/quality-loop-audit.ts) · [refactor-drift-audit](audit/refactor-drift-audit.ts)
[surface-matrix-audit](audit/surface-matrix-audit.ts) · [tool-usage-audit](audit/tool-usage-audit.ts)
[verifier-calibration-audit](audit/verifier-calibration-audit.ts)

## 窄机制与视觉探针（probes/，6 = 6 probes）

### analyze（5）

[ask-latency-probe](../probes/analyze/ask-latency-probe.ts)
[diagnose-probe](../probes/analyze/diagnose-probe.ts)
[explore-evidence-probe](../probes/analyze/explore-evidence-probe.ts)
[notes-audit-probe](../probes/analyze/notes-audit-probe.ts)
[orient-probe](../probes/analyze/orient-probe.ts)

### browser-visual（1）

[cdp-probe](../probes/browser-visual/cdp-probe.ts)

## 维护工具（tools/，45 = 43 tools + 2 queries）

### deploy/（7）

[hub-entry](../tools/deploy/hub-entry.ts) · [node-entry](../tools/deploy/node-entry.ts)
[prepare-env](../tools/deploy/prepare-env.ts) · [rotate-seat-tokens](../tools/deploy/rotate-seat-tokens.ts)
[stack](../tools/deploy/stack.ts) · [verify-docker](../tools/deploy/verify-docker.ts)
[verify-sandbox](../tools/deploy/verify-sandbox.ts)

### dev/（14）

[build-client](../tools/dev/build-client.ts) · [bundle-init](../tools/dev/bundle-init.ts)
[company-node-certification](../tools/dev/company-node-certification.ts) · [company](../tools/dev/company.ts)
[hooks-install](../tools/dev/hooks-install.mjs) · [hub-backup](../tools/dev/hub-backup.ts)
[methods-init](../tools/dev/methods-init.ts) · [migrate-team](../tools/dev/migrate-team.ts)
[rehearsal-init](../tools/dev/rehearsal-init.ts) · [setup](../tools/dev/setup.ts)
[team](../tools/dev/team.ts) · [typecheck](../tools/dev/typecheck.ts) · [window](../tools/dev/window.ts)
[workspace-git-root](../tools/dev/workspace-git-root.ts)

### release/（4）

[export-dist](../tools/release/export-dist.ts) · [market-index](../tools/release/market-index.ts)
[release](../tools/release/release.ts) · [shipped-shape](../tools/release/shipped-shape.ts)

### repo/（17）

[backlog-close](../tools/repo/backlog-close.ts) · [backlog-gc](../tools/repo/backlog-gc.ts)
[backlog-history](../tools/repo/backlog-history.ts) · [bug-coverage](../tools/repo/bug-coverage.ts)
[checks-index](../tools/repo/checks-index.ts) · [converge](../tools/repo/converge.ts)
[deliverables-index](../tools/repo/deliverables-index.ts) · [e2e-clean](../tools/repo/e2e-clean.ts)
[feedback-trace-export](../tools/repo/feedback-trace-export.ts) · [gen-catalog](../tools/repo/gen-catalog.ts)
[notes-archive](../tools/repo/notes-archive.ts) · [notes-seal](../tools/repo/notes-seal.ts)
[prune-runtime](../tools/repo/prune-runtime.ts) · [snapshot-motion](../tools/repo/snapshot-motion.ts)
[snapshot-path](../tools/repo/snapshot-path.ts) · [sync-dsh](../tools/repo/sync-dsh.ts)
[test-census](../tools/repo/test-census.ts)

### sim/（3）

[inspect](../tools/sim/deploy/inspect.ts) · [run](../tools/sim/deploy/run.ts)
[pev-audit](../tools/sim/pev-audit.ts)

## 结构门禁（checks/gates/，58 个模块）

清单唯一源 = 目录本身；装配 = [run-gates](run-gates.ts)，接线一致性由 `gate-wiring` 门禁强制。
