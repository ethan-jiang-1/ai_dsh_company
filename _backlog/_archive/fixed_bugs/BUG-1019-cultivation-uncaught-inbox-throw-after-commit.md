---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1019：commandAdopt/Reject/DutyCorrect 提交副作用后裸调 updateCollaborationInbox

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审建议并接入 redactHostPaths 脱敏路径
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
当 `collaboration-inbox.json` 损坏/高版本/软链时，执行 `/cultivation adopt`、`reject` 或 `duty-correct` 会在部署/落盘/发通知完成后抛出未捕获 `Error`（仅 `commandCorrectOrSuggest` 包了 `try/catch`），造成部分提交与用户重试错乱。

## 运行面
host（培养）

## 复现
```sh
sed -n '1230,1268p;1367,1382p;1450,1476p' packages/company-pack/src/host/cultivation/cultivation.ts
# updateCollaborationInbox 位于 try/catch 之外
```

## 根因与证据
`packages/company-pack/src/host/cultivation/cultivation.ts`（L1234,1264,1377,1470） 未捕获 `updateCollaborationInbox` 抛出的普通 `Error`，而命令总处理器仅捕获特定错误类。

## 失败类与同类排查
部分提交 / 异常漏接（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
与 `commandCorrectOrSuggest` 对齐，对提交后的收件箱回写加 `try/catch` 并返回带明确恢复指引的告警。

## 已修判定
损坏收件箱下执行三命令均返回可读告警而非未捕获异常，且明确标示已提交的主副作用。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/interface-card-and-seat-gate.spec.ts` BUG-1019 提交后收件箱写失败裸抛
- 绿：对 adopt/reject/duty-correct 提交后收件箱回写加 try/catch 脱敏告警后 `pnpm exec vitest run tests/host/cultivation/interface-card-and-seat-gate.spec.ts` 绿
- 提交：commit c634a581
