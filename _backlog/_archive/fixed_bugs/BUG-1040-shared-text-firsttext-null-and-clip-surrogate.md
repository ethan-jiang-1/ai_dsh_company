---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1040：firstText 遇 null 块抛 TypeError；clip 劈裂 UTF-16 代理对且负 max 反向切片

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（e56d8e91）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit e56d8e91
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
畸形 `team/message/queued` 块 `[null, { type: 'text', text: 'hi' }]` 直接崩溃 `firstText`；`clip('🚀abc', 1)` 返回孤立高代理 `\uD83D…`；`clip('hello', -1)` 返回 `hell…`。

## 运行面
lib（共享文本）

## 复现
```sh
node --import tsx/esm -e "import { firstText, clip } from './packages/company-pack/src/lib/shared/text.ts'; try { firstText([null, { type: 'text', text: 'hi' }]) } catch (e) { console.log('THROW:', e.message) }; console.log(JSON.stringify(clip('🚀abc', 1)), JSON.stringify(clip('hello', -1)))"
# THROW: Cannot read properties of null (reading 'type'); "\ud83d…" "hell…"
```

## 根因与证据
`packages/company-pack/src/lib/shared/text.ts`（L20-31,40-42） 缺 `isRecord(block)`、`max <= 0` 守卫与按码点截断。

## 失败类与同类排查
边界不变量 / 编码损坏（RE-31 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`firstText` 加 `isRecord(block)`；`clip` 在 `max <= 0` 返回 `''` 或 `'…'` 并复用码点安全截断。

## 已修判定
`firstText([null, ...])` 跳过空块；`clip('🚀abc', 1)` 无孤立代理；`clip('hello', -1)` 不反向切片。

## 修复证据

- 改动面：`packages/company-pack/src/lib/shared/text.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/shared/text-and-status.spec.ts` BUG-1040 firstText 空块抛错且 clip 劈裂代理对
- 绿：`firstText` 跳过非对象块、`clip` 按码点截断并守卫 `max <= 0` 后 `pnpm exec vitest run tests/lib/shared/text-and-status.spec.ts` 绿
- 提交：commit e56d8e91
