---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1106：CompanyGuideHub 静默吞掉损坏 deliverables-index.json 解析失败

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（da1d3d5f）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 7d695e73）— 修复全部 6 处 blocker（CompanyData/StreamWindow 类型补 historyTruncated 并接通 PresencePanel/company-tabs/live-matter-desk、useCultivationBoard 渲染期同步自增 scopeGenRef 并迁移 openContextOf、BUG-1105 补测 viewerSeatsStore 切盘立即重置）并完成真浏览器 client-load + ui-scene --isolated --expected 验收通过
>
> **留痕**：commit da1d3d5f
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`selectRecentDeliverablesWithMeta` 在 `parseCatalog(text) === null` 时返回 `{ items: [], skipped: 0 }`，右栏指南页只渲染 `truncated` 与 `skipped`，完全隐藏损坏或 schema 错误，看起来等同「无最近成品」。

## 运行面
client（ux）

## 复现
```sh
sed -n '64,74p;200,222p;338,354p' packages/company-pack/src/client/ux/company-guide.tsx
# 定位：parseCatalog 返回 null 时被折成 { items: [], skipped: 0 } 且 UI 零提示
```

## 根因与证据
`packages/company-pack/src/client/ux/company-guide.tsx`（行 66-70,200-220,338-352）（对比 `DeliverablesTab.tsx:359` 显式报错）。

## 失败类与同类排查
有损投影吞错误态（RE-51 Ch.03 / `BUG-298`/`BUG-310` 同族）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
返回值增加 `badShape: boolean` 并在 `CompanyGuideBody` 明确渲染损坏提示。

## 已修判定
输入非法 JSON 或错误 schema 时指南页显示明确错误而非静默隐藏。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-guide.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/ux/company-guide.spec.ts` BUG-1106 CompanyGuideHub 静默吞掉损坏 deliverables-index.json 解析失败
- 绿：修复后 `pnpm exec vitest run tests/client/ux/company-guide.spec.ts` selectRecentDeliverablesWithMeta 增加 badShape 并复用 deliverables.badShape 显式渲染
- 提交：commit da1d3d5f
