---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1109：subagentChatTitleFromSnapshot 忽略 ?parent= 参数、跨父遍历且跳过冷父会话 catalog

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（58063273）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 286fdc72）— 修复全部 3 处 blocker（tool-output-sanitizer 改用真实 tools/post-execute value 回归用例、环回边返回 [circular] 与超深返回 [truncated]、presented-domain 拆分兼容旧文件的 ledgerReadSchema）及高价值 NIT 后复验通过并完成真浏览器 client-load 验收
>
> **留痕**：commit 58063273
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
解析 `dsh-resource://subagentchat/session/agent-1?parent=p2` 时丢弃 `parent`，遍历 `projectionsBySession` 抢先返回其他父会话 `p1` 的同名 label；若 `p2` 为冷会话（仅在 `byId.p2.projectionValues.subagentCatalog`）则直接漏查；且 `Reflect.get(byId, ...)` 缺 `Object.hasOwn`。

## 运行面
client（ux）

## 复现
```sh
sed -n '62,100p' packages/company-pack/src/client/ux/subagent-chat-title.tsx
# 定位：丢弃 ?parent= 查询参数、无序遍历所有 parent、跳过冷 byId[parent] catalog
```

## 根因与证据
`packages/company-pack/src/client/ux/subagent-chat-title.tsx:64-98`（与自身注释承诺的四级回退不符）。

## 失败类与同类排查
跨父投影错乱 / 注释↔实现分裂（RE-51 Ch.03 / `BUG-636`/`1049` 同族）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
优先使用地址中的 `?parent=` 在热 `projectionsBySession` 与冷 `byId[parent].projectionValues.subagentCatalog` 查询，并补 `Object.hasOwn`。

## 已修判定
多父会话重名 `childId` 时准确展示 `?parent=` 指定父会话标签，冷父会话也能命中。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/subagent-chat-title.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/ux/subagent-chat-title.spec.ts` BUG-1109 subagentChatTitleFromSnapshot 忽略 ?parent= 且跳过冷父会话 catalog
- 绿：修复后 `pnpm exec vitest run tests/client/ux/subagent-chat-title.spec.ts` 解析 ?parent=（剥 #fragment）、field 加 Object.hasOwn，优先热后冷查指定父会话
- 提交：commit 58063273
