---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1255：instance-guard 的 localStorage getItem 无 try/catch：SecurityError 会从 startInstanceGuard 抛出 → apply 失败

> 严重级别：P2（健壮性/隐私模式：writeBeat 有 catch 但 check() 的读取没护）｜发现：2026-12-27｜状态：已修（5518851e）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 5518851e → 483b0388 复验）— PASS（首轮 1 blocker：1253 真实 DOM 结构；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 5518851eda7bee84f94e80a30701658742d4722d

## 症状

`instance-guard.ts:86-88` check() 直接 `view?.localStorage` 与 `storage?.getItem(KEY)` 无 try/catch；而 writeBeat（:40-57）有 catch 并注释说不可用 storage 应降级。localStorage getter 抛 SecurityError（受限 iframe / 隐私模式）时，异常从 startInstanceGuard / ctx.effect 抛出，可能让客户端 apply 失败。

## 运行面

client wiring instance-guard（启动期）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/wiring/instance-guard.spec.ts -t "BUG-1255" --reporter=verbose
# 修复前（红）：localStorage getter 抛 SecurityError 从 startInstanceGuard 抛出；修复后（绿）：try/catch 降级为无存储。
```

## 根因与证据

- `packages/company-pack/src/client/wiring/instance-guard.ts:86-88`（未护 localStorage 读取）；`:40-57`（writeBeat 已 catch）。
- 同族「storage 不可用应当降级」的注释。

## 失败类与同类排查

失败类 9（启动期健壮性）。去重：无。

## 最低层下沉

client 单元（stub localStorage getter throw）。载体：`tests/client/wiring/instance-guard.spec.ts`。

## 修复方案与范围

把 localStorage 读取包 try/catch，失败按「无 storage」降级（不警告、不抛）。

## 已修判定

getItem 抛 SecurityError 时 startInstanceGuard 不抛、行为同无存储。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/instance-guard.ts`、`tests/client/wiring/instance-guard.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1255 的回归测试）运行 `npx vitest run tests/client/wiring/instance-guard.spec.ts -t "BUG-1255"` 实测 1 failed | 13 skipped (14)（localStorage getter 抛 SecurityError 从 startInstanceGuard 抛出）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/instance-guard.spec.ts -t "BUG-1255"` 实测 1 passed | 13 skipped (14)；同批 5 套 53 用例、typecheck/lint/dup 绿。
- 提交：commit 5518851e
- 首修 5518851e；1253 盲审 blocker 后最终提交 483b0388。
