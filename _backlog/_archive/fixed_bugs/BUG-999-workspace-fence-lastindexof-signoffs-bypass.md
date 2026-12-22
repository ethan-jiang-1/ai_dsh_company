---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-999：hostOwnedWorkspaceWrite 用 lastIndexOf 回归绕过 signoffs/ 与 final.md 占位保护

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（9fa8b887）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent dcfcfba6 — 盲审 PASS（0 blocker）
>
> **留痕**：commit 9fa8b887
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
写 `.dsh-company/deliverables/<slug>/signoffs/.dsh-company/deliverables/decoy/evil.md` 或 `.../final.md/.dsh-company/deliverables/decoy/evil.md` 时，写围栏返回允许，公司角色可写入 host 独占的 `signoffs/` 或将 `final.md` 当目录占位。

## 运行面
host（围栏）

## 复现
```sh
node --import tsx/esm -e "import { hostOwnedWorkspaceWrite } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'; console.log(hostOwnedWorkspaceWrite('/ws', '/ws/.dsh-company/deliverables/deal1/signoffs/.dsh-company/deliverables/decoy/evil.md'))"
# 输出：undefined（应返回拒绝原因）
```

## 根因与证据
`packages/company-pack/src/host/fs/workspace-fence-rules.ts:371-389` 在第五轮提交 `e5e58abf`（BUG-997）把 `indexOf` 改成 `lastIndexOf` 而非遍历所有出现位置，导致末尾诱饵 `.dsh-company/deliverables/decoy/` 遮蔽外层受保护段。

## 失败类与同类排查
安全围栏绕过 / 第五轮修复回归（RE-31 Ch.07 `RES-REM`）。同类排查：`compliance-guards.ts:246-263` 仍用 `indexOf`（见 BUG-1009）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
改为循环检查 `deliverableMarker` 的每一次出现位置，任一段命中 `signoffs`/`final.md`/`drafts/*.md` 占位即拒绝。不改 vendor。

## 已修判定
嵌套诱饵路径写入 `signoffs/` 或 `final.md/...` 均被 `hostOwnedWorkspaceWrite` 拒绝，同时保留外层同名目录不遮蔽内层受保护段的 BUG-997 正例。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：修复前 `pnpm exec vitest run tests/host/fs/workspace-fence-rules.spec.ts` BUG-999 放行末尾诱饵遮蔽的 signoffs/ 与 final.md/ 写入
- 绿：改为 `collectDeliverableSegments` 遍历全部段对齐 deliverables/ 后 `pnpm exec vitest run tests/host/fs/workspace-fence-rules.spec.ts` 绿
- 提交：commit 9fa8b887
