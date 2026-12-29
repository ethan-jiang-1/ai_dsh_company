# Agent Note: 冷卡 recurrence 模块别名统一归一

Status: implemented

> Owns: `tools/lib/repo/escape-ledger.ts#loadBugRecords`
> Pin: `tests/tools/escape-ledger.spec.ts`
> Supersedes: 部分 `notes/implemented/process/2026-12-27-recurrence-cap-at-measured-baseline.md`

## 问题

`escape-stats.json` 的冷记录只保留旧 `.mjs` moduleCounts。`loadBugRecords` 把这些键原样送入 recurrence 聚合，而现行路径已经改为 `.ts`，同一模块因此被拆成两个 key。结果是 `escape-rate-audit` 的 circuit-breaker 计数虚高，不能作为严格棘轮。

## 决定

在 `loadBugRecords` 将冷记录合并进 ledger 前，对 modules 复用已有 `normalizeModulePath` 并去重。热卡文本与冷卡聚合值使用同一归一规则，避免旧后缀／新后缀分叉。随后把 `DEFAULT_MAX_CIRCUIT_BREAKERS` 从 234 收紧到 232（本轮实测），并更新回归测试。

## 备选方案

- 直接改 `escape-stats.json` 的 moduleCounts：历史快照不可改写，且下次导入冷账会复发。
- 只在报告层合并展示：内部 recurrence 计数仍分叉，cap 无法作为单值棘轮。
- 忽略旧 `.mjs`：会丢掉真实历史证据，也让同一模块的双写别名继续分裂。

## 后果

30 天 circuit-breaker 从 234 降到 232，cap 同值只降不升；`recurrenceHotspots` 为 171，`structuralDebtTop` 仍按跨日波次排序。旧 `.ts` 路径不存在时仍只做后缀归一，不会伪造新文件。

## 验证

- `tests/tools/escape-ledger.spec.ts`：冷 stats 旧后缀归一为 `tools/dev/window.ts`。
- `tests/checks/audit-scripts.test.ts`：`--max-circuit-breakers` 默认值断言；设 231 时 exit 1 并报 `CIRCUIT_BREAKER count ... exceeds --max-circuit-breakers 231`。
- `checks/audit/escape-rate-audit.ts`：`DEFAULT_MAX_CIRCUIT_BREAKERS` 的源码默认值。
