---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1047：CompanyHqPage runBucketAction 与 5 个调用方全无 catch 吞掉 RPC 拒绝

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（0d7c53d8）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：盲审（1d5bab12，PASS）
>
> **留痕**：commit 0d7c53d8
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
点击采纳/拒绝/纠正/请签/切脉冲时若 `cultivationActions.run` 拒绝，按钮无声解锁、无错误提示并触发 unhandled rejection。

## 运行面
client（HQ）

## 复现
```sh
sed -n '1485,1598p' packages/company-pack/src/client/ux/company-hq.tsx
# runBucketAction 及 5 个调用方均无 catch
```

## 根因与证据
`packages/company-pack/src/client/ux/company-hq.tsx:1487-1595`（对比同文件 `handleRevokeRule` 已包 `try/catch`）。

## 失败类与同类排查
静默吞错 / UI 错误态缺失。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在 `runBucketAction` 统一捕获异常并写入 `bucketFeedback`。

## 已修判定
5 个动作在 RPC reject 时均显示可读错误提示且无 unhandled rejection。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：`pnpm exec vitest run tests/client/ux/company-hq.spec.ts`（修前 runBucketAction 无 catch 吞掉 RPC 拒绝且无反馈）
- 绿：`pnpm exec vitest run tests/client/ux/company-hq.spec.ts`（50/50 全绿）
- 提交：commit 0d7c53d8
