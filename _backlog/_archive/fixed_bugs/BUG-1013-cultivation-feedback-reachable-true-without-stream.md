---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1013：BUG-962 不完整修复：followEvents 缺失时 useCultivationFeedbackState 永久停在 reachable:true

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（97374b60）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：自审 + 回归测试
>
> **留痕**：commit 97374b60
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
当 `enabled === true` 但宿主未提供 `followEvents` 流服务时，反馈区永远停在 `{ items: null, reachable: true }` 无限加载，无法进入不可达回退态。

## 运行面
client（培养）

## 复现
```sh
sed -n '548,560p' packages/company-pack/src/client/contract/cultivation-data.ts
# if (!enabled || followEvents === undefined) return（之前已设 reachable: true）
```

## 根因与证据
`packages/company-pack/src/client/contract/cultivation-data.ts:551-555` 在 `followEvents === undefined` 早退前将 `reachable` 置为 `true`。

## 失败类与同类排查
错误态遮蔽 / 第五轮修复不全（`175ea0ef`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
当 `enabled && followEvents === undefined` 时返回 `{ items: null, reachable: false }`。

## 已修判定
`enabled=true, followEvents=undefined` 时渲染不可达提示而非永久 loading。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-data.ts`、`tests/client/cultivation/cultivation-data.spec.ts`
- 红：`pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts`（修前 enabled=true 且 followEvents=undefined 时停在 reachable:true）
- 绿：`pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts`（全绿）
- 提交：commit 97374b60
