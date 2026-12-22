---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1010：非角色名 ceo preset 子会话回退 effectiveRole=ceo，绕过 final.md 锁

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审拦截 drafts/* 代笔漏判后补入 knownActor
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
在 CEO 下创建继承 `preset === 'ceo'` 且名字非角色名（如 `research-helper`）的子会话时，守卫将其 `effectiveRole` 视为 `ceo`，允许子会话写 `final.md` 与 `drafts/ceo.md`。

## 运行面
host（委派守卫）

## 复现
```sh
sed -n '592,602p;734,746p' packages/company-pack/src/host/delegation/compliance-guards.ts
# const effectiveRole = namedChildRole ?? preset
```

## 根因与证据
`packages/company-pack/src/host/delegation/compliance-guards.ts`（L595-596,736-743） 当 `deps.isChild === true && preset === 'ceo'` 且 `canonicalRoleName(deps.agentName)` 为 `undefined` 时静默回退 `preset`（`'ceo'`）。

## 失败类与同类排查
权限回退过宽（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`isChild === true` 的子会话不得因无法识别角色名而获得 root CEO 专属的 `final.md` / `drafts/ceo.md` 写权限。

## 已修判定
子会话 `preset='ceo', agentName='research-helper'` 写 `final.md` 被拒绝。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` BUG-1010 非角色名 ceo 子会话可写 final.md 与 drafts/ceo.md
- 绿：将未命名 ceo 子会话映射到 `ceo-child` 并纳入 `knownActor` 与 spawn 通道检查后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` 绿
- 提交：commit c634a581
