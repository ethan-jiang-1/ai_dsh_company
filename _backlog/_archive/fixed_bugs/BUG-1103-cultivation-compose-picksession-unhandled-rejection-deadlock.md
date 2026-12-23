---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1103：CultivationCompose pickSession 漏 try/catch/finally 致 readPreview 拒绝后提交按钮永久锁死

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（da1d3d5f）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 7d695e73）— 修复全部 6 处 blocker（CompanyData/StreamWindow 类型补 historyTruncated 并接通 PresencePanel/company-tabs/live-matter-desk、useCultivationBoard 渲染期同步自增 scopeGenRef 并迁移 openContextOf、BUG-1105 补测 viewerSeatsStore 切盘立即重置）并完成真浏览器 client-load + ui-scene --isolated --expected 验收通过
>
> **留痕**：commit da1d3d5f
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`pickSession` 置 `contextStatus='loading'` 后 `await sources.readPreview(...)` 无 `try/catch/finally`，5 处调用点均 `void pickSession(...)`；一旦 promise reject 便产生未捕获拒绝并永久禁用提交按钮与隐藏补充背景。

## 运行面
client（cultivation）

## 复现
```sh
sed -n '153,185p;445,455p;525,535p' packages/company-pack/src/client/cultivation/CultivationCompose.tsx
# 定位：:153-182 无 try/catch/finally；5 处调用均 fire-and-forget
```

## 根因与证据
`packages/company-pack/src/client/cultivation/CultivationCompose.tsx:153-182`。

## 失败类与同类排查
未捕获拒绝 / UI 状态死锁（`BUG-958`/`BUG-959` 同族）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
用 `try/catch/finally` 包裹 `readPreview`，异常时复位 `contextStatus`、`inflight.current` 并显式展示错误态。

## 已修判定
`readPreview` reject 后无 unhandled rejection，提交按钮恢复可用或显式报错。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-compose-context.spec.ts` BUG-1103 pickSession 漏 try/catch/finally 致 readPreview reject 死锁 UI
- 绿：修复后 `pnpm exec vitest run tests/client/cultivation/cultivation-compose-context.spec.ts` try/catch/finally 复位 contextStatus/inflight 并显式报错
- 提交：commit da1d3d5f
