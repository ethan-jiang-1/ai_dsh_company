# Agent Note: 30 天 circuit-breaker 上限收紧到实测 219

Status: implemented

> Owns: `checks/audit/escape-rate-audit.ts#DEFAULT_MAX_CIRCUIT_BREAKERS`
> Pin: `tests/checks/audit-scripts.test.ts`
> Supersedes: 无

> **2026-12-30 部分取代**：冷卡 `moduleCounts` 的旧 `.mjs` 别名与失活旧路径在加载时归一后，30 天实测为 227，
> `DEFAULT_MAX_CIRCUIT_BREAKERS` 与测试默认值已更新为 227；见
> [冷卡 recurrence 模块别名统一归一](../bug-fix/2026-12-30-cold-module-alias-normalization.md)。
> **2026-12-31 部分取代**：默认 cap 收紧到 226，并新增 per-module baseline 与 `--as-of` 固定时钟；
> 见 [复发热点按模块非增棘轮，审计时钟可固定](./2026-12-31-per-module-recurrence-ratchet-and-frozen-clock.md)。

## 问题

`escape-rate-audit` 的默认 circuit-breaker 上限是 227，而 30 天实测是 219：还剩 8 个模块的增长空间，
“2-strike 必须做 L1 前提攻击”的闸没有真正卡住。30 天账本同时有 166 个 multi-wave hotspot；
其中已修卡都带具名守卫，但模块级复发债没有封口，当前 convergence 仍是黄项。

## 决定

把 `DEFAULT_MAX_CIRCUIT_BREAKERS` 从 227 收紧到实测 219；`tests/checks/audit-scripts.test.ts`
固定 30 天 219 通过、218 失败，并锁住源码默认值。上限只许继续下降。本轮已用
[外置 wiki file-only 边界](../architecture/2026-12-27-wiki-root-file-only-boundary.md) 在
`workspace-fence-rules.ts`（多波次 hotspot）做一次 L1 边界重切；top hotspot 的后续修复必须先写
前提攻击，不能再堆第 3 个局部补丁。

## 备选方案

- **直接降到 0**：没有完成 top 模块的 L1 重切前会让整仓常红，等于逼人提 cap；否决。
- **维持 227**：留下 8 个增长位，和“只降不升”的账本口径相反；否决。
- **新建第 59 道 gate**：`MAX_GATES = 58` 封顶，且既有 audit CLI 已有测试载体；否决。

## 后果

- **付出**：30 天 circuit-breaker 数再涨一个就会红；166 个 multi-wave hotspot 仍需逐批 L1，当前没有清零。
- **买到**：复发热点不再有“还差 8 个”的缓冲；任何 cap 上调都要改测试，不能静默放宽。

## 验证

- 钉住它的检查：`tests/checks/audit-scripts.test.ts` 的上限通过 / 低于上限失败断言与源码默认值断言；
  `node --import tsx/esm checks/audit/escape-rate-audit.ts --window-days 30 --json`。
- 红长什么样：把默认值改回 227，源码字面量断言红；把 30 天阈值设 218，CLI 点名
  `CIRCUIT_BREAKER count 219 exceeds --max-circuit-breakers 218`。
