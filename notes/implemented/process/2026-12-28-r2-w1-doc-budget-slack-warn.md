# Agent Note: doc-budget 的 SLACK_FLOOR 改为非阻塞 WARN，保留 HEADROOM_FLOOR

Status: implemented

> Owns: `checks/gates/doc-budget.ts#run`
> Pin: `tests/checks/gates-negative.test.ts`
> Supersedes: 无

## 问题

`doc-budget` 的空置下限（`bytes < ceil(cap*(1-0.2))`）会对「把文档裁短」判 FAIL：二轮 confidence gate 的 G3 P1 实测把 `docs/policy.md` 裁到 75% 会红。该规则原本买来的收益（防预算 cap 长期高于内容、诱导把决策索引抄回文档）不能丢（G2 理由考古），但硬 FAIL 惩罚正常瘦身。

## 决定

`doc-budget.run` 的 slack 分支改为 `warn('doc-budget', detail)`（非阻塞；进 verify 汇总行）；`warn` 回调缺席时仍 `fail`（fail-closed）。`SLACK_FLOOR` 常量保留为 WARN 阈值；`HEADROOM_FLOOR` 仍是 FAIL；超 cap、缺文件、单行墙、skills / active-index 的 FAIL 全部不变。`docs/AGENTS.md` 的棘轮语义句同步改为「报 WARN（非阻塞）」。

## 备选方案

- **裸删 SLACK_FLOOR**：丢失「cap 长期悬空」信号，G2 判为不能按字面执行。
- **保留 FAIL**：继续惩罚正常瘦身（G3 P1 已复现 75% 裁切判红）。
- **改为只读审计或独立脚本**：新增入口与调度；WARN 复用 `verify` 汇总行更轻且仍可见。

## 后果

- **买到**：裁短文档不再判红，空置信号以 WARN 保留并进 verify 汇总行。
- **付出**：空置不再是硬门，可能被忽视；cap 仍可能长期悬空。
- **未覆盖**：39 份紧绷文档的「放宽留白」（cap 提额）拆 W1-A2，不在本变更内。

## 验证

- `tests/checks/gates-negative.test.ts`：空置 >20% 报 WARN 不红；`warn` 缺席时 FAIL；docs >95% headroom 仍 FAIL；超 cap / 单行墙 / 缺文件仍红。
- `tests/checks/gate-mutation.test.ts`：删空置 WARN 分支 → slack 夹具的 WARN 静默消失。
- 真树反证：临时把 `docs/guides/orient.md` 的 cap 抬到 20000 → `pnpm verify --only doc-budget` 出 WARN 且 exit 0；把分支换回 `fail` → exit 1 FAIL；还原 → PASS。

相关：W1-B [What 契约接线](../../archived/process/2026-12-28-r2-w1b-what-contract-wiring.md)。
