---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1070：useCultivationBoard 防连击锁使用可复用字符串 scopeKey，存在 A→B→A ABA 竞态与冒号碰撞

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（da1d3d5f）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 7d695e73）— 修复全部 6 处 blocker（CompanyData/StreamWindow 类型补 historyTruncated 并接通 PresencePanel/company-tabs/live-matter-desk、useCultivationBoard 渲染期同步自增 scopeGenRef 并迁移 openContextOf、BUG-1105 补测 viewerSeatsStore 切盘立即重置）并完成真浏览器 client-load + ui-scene --isolated --expected 验收通过
>
> **留痕**：commit da1d3d5f
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
B11（`97374b60` / `BUG-1012`）用 `${currentSessionId}:${viewer}` 标识作用域。会话从 `A → B → A` 切换且 RPC #1 未返时，返回 `A` 后 `lastScopeRef.current === runScope` 再次为真，旧 RPC #1 解决时会错误解开 RPC #2 的防连击锁并覆写 `outcomes` 与触发回调；且未转义 `:` 导致 `("a:b","c")` 与 `("a","b:c")` 碰撞。

## 运行面
client（cultivation）

## 复现
```sh
rg -n "lastScopeRef|scopeKey|runScope" packages/company-pack/src/client/cultivation/use-cultivation-board.tsx
# 定位：:113-128, :164-189（用字符串 sessionId:viewer 比较，而非单调递增 epoch 计数器）
```

## 根因与证据
`packages/company-pack/src/client/cultivation/use-cultivation-board.tsx`（行 113-128,164-189） 缺少单调递增 `scopeGenRef.current += 1`（对比 B5 `hub-duty.ts`（行 239,274） 正确使用了 `epochGen`）。

## 失败类与同类排查
并发 ABA 竞态 / `BUG-1012` 不完整修复（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
引入单调递增 `scopeGenRef`，作用域变化时自增并清空在途锁，仅当 `scopeGenRef.current === runGen` 时允许解锁与写回。

## 已修判定
`A → B → A` 竞态下旧 RPC #1 不解开 RPC #2 的锁、不覆写结果、不触发新作用域回调。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/use-cultivation-board.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-board-actions.spec.ts` BUG-1070 可复用 scopeKey 字符串存在 A→B→A ABA 竞态与冒号碰撞
- 绿：修复后 `pnpm exec vitest run tests/client/cultivation/cultivation-board-actions.spec.ts` 渲染期同步自增单调 scopeGenRef + 独立 sessionId/viewer 字段，openContextOf 与 run 统一校验代际
- 提交：commit da1d3d5f
