---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1061：team-migration 仅查动作根软链且悬空计 copied；tool-usage-audit 双计多代且漏 group:true

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（0d7c53d8）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：盲审（1d5bab12，PASS）
>
> **留痕**：commit 0d7c53d8
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`applyTeamMigration` 仅对根路径做 `lstatSync`，漏检父/嵌套 symlink 并用 `existsSync` 把悬空软链计为 `copied`；`tool-usage-audit` 未复用 `pickSessionLog` 与 `flattenCordisRows`，双计 `v3`+`v4` 且跳过非 `cordis:group` 的 `group: true` 组。

## 运行面
tools（运维/审计）

## 复现
```sh
sed -n '112,163p' tools/lib/dev/team-migration.ts && sed -n '68,74p;295,302p' tools/lib/session/tool-usage-audit.ts
```

## 根因与证据
`tools/lib/dev/team-migration.ts:112-163` 与 `tools/lib/session/tool-usage-audit.ts`（L70-72,298）。

## 失败类与同类排查
symlink 检查不全 / 共享原语分叉。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
迁移递归检查源/目标及父链软链并用 `lstatSync` 计数；审计复用 `pickSessionLog` 与 `flattenCordisRows`。

## 已修判定
嵌套/父链软链被拒绝；多代会话目录仅计最新一代且 `group: true` 组被审计。

## 修复证据

- 改动面：`tools/lib/dev/team-migration.ts`、`tools/lib/core/repo-markdown.ts`、`tools/lib/session/tool-usage-audit.ts`、`tests/tools/team-migration.spec.ts`、`tests/tools/repo-markdown.spec.ts`、`tests/session/tool-usage-audit.spec.ts`
- 红：`pnpm exec vitest run tests/tools/team-migration.spec.ts tests/tools/repo-markdown.spec.ts tests/session/tool-usage-audit.spec.ts`（修前迁移漏检父链/嵌套/悬空软链，审计双计多代且漏 group:true/cordis:group）
- 绿：`pnpm exec vitest run tests/tools/team-migration.spec.ts tests/tools/repo-markdown.spec.ts tests/session/tool-usage-audit.spec.ts`（全绿）
- 提交：commit 0d7c53d8
