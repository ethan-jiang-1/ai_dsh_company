# Agent Note: 复发热点按模块非增棘轮，审计时钟可固定

Status: implemented

> Owns: `tools/lib/repo/escape-ledger.ts#recurrenceBaselineProblems`
> Pin: `tests/checks/audit-scripts.test.ts`
> Supersedes: 部分 notes/implemented/process/2026-12-27-recurrence-cap-at-measured-baseline.md（默认 cap 与单一模块总数口径）

## 问题

`CIRCUIT_BREAKER` 上限只数“有多少个模块越线”：已有热点再多收一张同模块的复发卡，只要没新增模块，数字不动；2026-12-30 的账本还有 161 个跨波次热点。与此同时，测试用 `Date.now()` 的 30 天窗口把绝对数 227/226 写死，跨到第二天少一张卡就会把 `cbBelow` 断言变红，逼维护者在“调高 cap”与“忽视测试”之间选。两个问题都让复发防线从“可执行”退回“靠自觉”。

## 决定

`escape-rate-audit` 新增 `--as-of` 固定窗口时钟，审计测试用固定日期而非当前日期；默认 cap 收紧到 226。新增 `checks/lib/escape-recurrence-baselines.json`：以 2026-12-31 的 168 个 `recurrenceHotspots` 为初始基线，按模块保存计数。审计默认执行 per-module 棘轮：出现新热点或已有热点增长即 exit 1，消息点名模块、当前值与 baseline；只允许之后降 baseline。`--recurrence-baseline` 仅用于测试和治理复盘，不能用来吞掉默认基线的失败。

## 备选方案

- 只继续收紧全局 cap：拦不住已有模块的下一张卡；且 cap 是全局数字，无法告诉实施者哪条缝该做前提攻击。
- 把 30 天窗口改成固定历史窗口：会让新复发永远不可见；`--as-of` 只是测试/复盘的可复现入口，默认仍跟随当前时间。
- 把每个热点交给 LLM eval：复发是确定性开发路径，L4 不能替代模块级代码刹车。

## 后果

任何新复发都会成为红门，必须先做 L1 前提攻击或降旧账，不能再靠全局 cap 混过去；代价是新功能改动碰到旧热点时必须连带重切，baseline 只降不升且需随 healed 账本手工下调。`--as-of` 让 CI 的计数断言可重复，而默认审计仍对当前窗口生效。`vendor/dsh` 零改动。

## 验证

- `tests/checks/audit-scripts.test.ts`：固定 `--as-of` 的 cap 边界通过/失败；把 baseline 中的某热点减一后 CLI 必须 exit 1 点名并命中棘轮错误，恢复原 baseline 后绿。
- `node --import tsx/esm checks/audit/escape-rate-audit.ts --window-days 30 --as-of 2026-12-31 --json`：默认审计在冻结时钟下通过。
- `pnpm test:checks` 与 `pnpm verify`。
