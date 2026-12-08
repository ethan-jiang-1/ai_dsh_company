---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-644：TS 迁移残留三件——整页壳死 CSS 规则、官方指南里复制第二份「非公司会话」判据、活面 `.mjs` 注释指针

> 严重级别：P2（维护债：死规则会让退役布局被"复活"成第二套事实，复制判据改一处漏一处）｜发现：2026-12-09｜状态：已修｜审查：agent — 全链 + 四档车道
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `19deb16f`（TS 迁移残留清理）

## 症状

1. `primitives.module.css` 仍定义随培养全页壳（BUG-640 已删）退役的 **6 个类**：`.wk-view`、`.wk-view-tabs`、`.wk-view-body`、`.wk-tab`（含 hover / aria-selected / focus-visible 三处分组引用）、`.wk-motion`（reduced-motion 分组）、`.wk-visually-hidden`——零源码引用；
2. `company-guide.tsx` 里内联复制了 `workspace-text.isNonCompanyPreset` 的判据表达式（`typeof presetRaw === 'string' && presetRaw !== '' && !isRoleId(presetRaw)`），两处事实源；
3. `tools/release/export-dist.ts` 的活面注释仍写「自 `run-gates.mjs` §0 迁出」，指一个不存在的 `.mjs`。

## 运行面

`packages/company-pack/src/client/contract/primitives.module.css`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-hq.module.css`（注释里指向已不存在的 `.viewArea`）、`tools/release/export-dist.ts`。

## 复现

```sh
rg -n "wk-view|wk-view-tabs|wk-view-body|\.wk-tab\b|wk-motion\b|wk-visually-hidden" packages/company-pack/src/client --glob '*.css'
rg -n "typeof presetRaw === 'string'" packages/company-pack/src
```

## 根因与证据

- 死 CSS：2026-11 培养入口收归 HQ，全页壳组件删了（BUG-640 收尾），但其布局原语留在 `primitives.module.css`；`wk-tab` 的 12 处"引用"经核对都是 `wk-tab-title` / `wk-tab-icon`（前缀误命中），`.wk-tab` 本体零引用。
- 复制判据：`company-guide` 与 `workspace-text.ts` 各写一份同样的三段式；`isNonCompanyPreset` 已是导出谓词（`company-slot-register`/`company-hq` 都用它）。
- `.mjs` 指针：TS 对齐后 `.mjs` 只存在于历史注释里（活的 `.mjs` 文件为零）。

## 失败类与同类排查

- 失败类：#6 工具链/仓卫（死件与复制事实源）。
- 同类排查（**故意不改**，留档）：`tools/lib/repo/asset-consumers.ts` 的 `.mjs` needle **是有意的**——`tests/tools/asset-consumers.spec.ts` 明确断言"计入 docs 显式 `.mjs` 路径"，删掉会让 census 漏掉退役指针。本卡试删时被该 spec 挡回，已复核并保留。
- `checks/gates/preset-required-config.ts` 里 `scripts/verify.mjs` 是**转引 postmortem 原文**，保留原样。

## 修复方案与范围

删 6 条死规则与 2 处分组引用；`company-guide` 改调 `isNonCompanyPreset`（唯一判据）；清掉 `run-gates.mjs` 与 `.viewArea` 两处死注释指针。零 `vendor/dsh/` 改动、零行为变化。

## 已修判定

- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿，且 `client-css.spec.ts` 的「退役整页壳类不得回归」与 `company-guide.spec.ts` 的「判据单一事实源」两条具名守卫在册；
- 真浏览器四档车道（`--seeded`、`--seeded --lang en`、`--seeded --audit-layout`、`--audit-layout --slash-check`）全绿（CSS 删除未影响实际布局）。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/primitives.module.css`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-hq.module.css`、`tools/release/export-dist.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/company-guide.spec.ts`
- 红：`npx vitest run tests/client/ui/client-css.spec.ts`
- 绿：`npx vitest run tests/client/ui/client-css.spec.ts`
- 提交：commit 19deb16f

红 = 把 `.wk-view`/`.wk-tab` 等退役规则放回 `primitives.module.css` ⇒ 「退役整页壳类不得回归」用例红；
把 `guide` 的 `isNonCompanyPreset(presetRaw)` 换回内联表达式 ⇒ 「判据单一事实源」用例红。
绿 = 两条用例随全量 342 文件 3560 用例通过；`typecheck`/`lint`/`dup`/`verify` 全绿；
真浏览器 `--seeded`、`--seeded --lang en`、`--seeded --audit-layout`、`--audit-layout --slash-check` 四档全绿。
