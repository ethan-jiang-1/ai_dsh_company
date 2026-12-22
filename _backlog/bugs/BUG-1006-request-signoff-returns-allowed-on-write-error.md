---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1006：request_signoff 落盘签字记录失败后仍向模型返回 allowed-once

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
人类批准后若 `writeCompanyAtomic` 抛错（磁盘满/只读/symlink 拒绝），工具返回 `{ decision: 'allowed-once', note: '...未写入...' }` 并提前 return，模型看到批准结果继续越线落稿，且 `collaboration-inbox` 请求永久停在 `open`。

## 运行面
host（审批工具）

## 复现
```sh
sed -n '325,355p' packages/company-pack/src/host/commands/signoff-tool.ts
# catch 分支原样返回 decision（'allowed-once'）并跳过 markSignoffRequestDecided 与 receipt
```

## 根因与证据
`packages/company-pack/src/host/commands/signoff-tool.ts:331-345` 把写盘失败当提示语拼入 `note`，未将 `decision` 降级为 fail-closed 错误态，也未处理 `matched` 请求一致性。

## 失败类与同类排查
副作用失败未 fail-closed / 审计不一致（RE-31 Ch.05/07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`allowed-once` 落盘失败时返回 fail-closed 的非批准状态（如 `unavailable` 或显式错误），阻止模型继续按已双签落稿并给出重试引导。

## 已修判定
注入 `writeCompanyAtomic` 抛错时，工具不返回 `allowed-once`。
