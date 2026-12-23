---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1105：registerSidebarIdentity 切盘在途期间未重置 identityStore 与 viewerSeatsStore 造成跨盘路由串扰

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（da1d3d5f）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 7d695e73）— 修复全部 6 处 blocker（CompanyData/StreamWindow 类型补 historyTruncated 并接通 PresencePanel/company-tabs/live-matter-desk、useCultivationBoard 渲染期同步自增 scopeGenRef 并迁移 openContextOf、BUG-1105 补测 viewerSeatsStore 切盘立即重置）并完成真浏览器 client-load + ui-scene --isolated --expected 验收通过
>
> **留痕**：commit da1d3d5f
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
从多节点工作区 A（`self: 'cfo'`）切换至慢响应单机工作区 B 时，`identityStore` 与 `viewerSeatsStore` 仅在读取完成后或 `target===undefined` 时重置，在途窗口内 `InlineCoachingOverlay` 会沿用 A 的 `isRemoteColleague` 把本应 `enact` 的指令错路由为 `suggest`。

## 运行面
client（index / contract）

## 复现
```sh
sed -n '908,960p' packages/company-pack/src/client/index.ts
# 定位：targetKey 变更时未立刻 reset identityStore / viewerSeatsStore
```

## 根因与证据
`packages/company-pack/src/client/index.ts:908-958`（对比 `useWorkspaceText` 在 `BUG-394` 已于切换瞬间重置）。

## 失败类与同类排查
跨盘脏状态泄漏 / 有损投影（RE-51 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`targetKey` 变化瞬间立刻 reset `identityStore` 与 `viewerSeatsStore`（或置 `loading` 态）。

## 已修判定
切盘读取未完成期间不会读到上一工作区的品牌与远程席位路由。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`
- 红：修复前 `pnpm exec vitest run tests/client/company-client-lifecycle-and-surface.spec.ts` BUG-1105 registerSidebarIdentity 切盘在途期间残留旧品牌与旧远程席位路由
- 绿：修复后 `pnpm exec vitest run tests/client/company-client-lifecycle-and-surface.spec.ts` targetKey 改用无碰撞序列化且变更瞬间立即 reset identityStore 与 viewerSeatsStore
- 提交：commit da1d3d5f
