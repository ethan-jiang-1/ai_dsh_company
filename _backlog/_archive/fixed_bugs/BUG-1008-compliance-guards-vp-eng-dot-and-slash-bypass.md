---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1008：BUG-978 不完整同类：vp-eng.lead 与 ceo/helper、ceo.assistant、cfo(1) 绕过防冒充守卫

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审建议并扩展分隔符字符集
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
公司 preset 调 `subagent`/`subagent_fork`/`subagent_research`/`quality_loop_*` 时，传 `name: "vp-eng.lead"`、`ceo/helper`、`ceo.assistant` 或 `cfo(1)` 可绕过角色冒充拦截。

## 运行面
host（委派守卫）

## 复现
```sh
sed -n '184,202p;693,708p' packages/company-pack/src/host/delegation/compliance-guards.ts
# :186 删除点号使 vp-eng.lead 变 vpenglead；前缀只认 - 与 :
```

## 根因与证据
`packages/company-pack/src/host/delegation/compliance-guards.ts:186-198` 删除了 `.`/`。`，前缀判定仅认 `${token}-` / `${token}:`；`:695-705` 的 `isVpEngLead` 仅匹配 `[\s_-]+` 不含 `.`。

## 失败类与同类排查
归一化分叉 / 边界绕过（RE-31 Ch.02/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在去点号前将 `.`/`/`/`(` 等分隔符统一归一化到 `-`，或对 `isVpEngLead` 与前缀规则用同一词边界规范化原语。

## 已修判定
`vp-eng.lead`、`ceo/helper`、`ceo.assistant`、`cfo(1)` 均被防冒充守卫拦截。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` BUG-1008 vp-eng.lead/ceo/helper/cfo(1) 绕过防冒充
- 绿：统一将分隔符折叠到 `-` 并更新 `isVpEngLead` 正则后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` 绿
- 提交：commit c634a581
