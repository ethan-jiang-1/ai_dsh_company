---
status: 已修
severity: P0
opened: 2026-12-08
---

# BUG-631：对比度审计脚本被转译器 helper 污染，页面里 `ReferenceError: __name is not defined` ⇒ WCAG 守卫退化为"永远零检查"

> 严重级别：P0（静默假绿）｜发现：2026-12-08｜状态：已修｜审查：agent — 回归守卫 + 车道实跑
>
> **场景**：TS 对齐后 `tools/lib/probe/browser-audit.ts` 由 `.mjs` 转 `.ts`，所有探针改由 `tsx` 承载。

> **留痕**：commit `d76e6c2f`（TS 对齐后探索工具链与 CSS 迁移缺陷批）

## 症状

真浏览器里调用 `scanVisibleCompanyContrast()`（`tools/drivers/explore-session.ts`）或在 `cdp-probe --audit-layout` 中跑对比度步骤时，页面上下文直接抛：

```text
ReferenceError: __name is not defined
    at relativeLuminance (eval ...)
    at contrastRatio (eval ...)
```

被 `cdp-probe` 捕获后表现为 `wcag-contrast light: checkedCount=0 < 8` / `hq-wcag-contrast … checkedCount=0`——即**审计脚本一个元素都没检查**，亮/暗双主题的 WCAG AA 守卫（`BUG-609` 回归防线）从"断言"退化成"永远无检查"，UI 对比度回归可以静默上线。

## 运行面

`tools/lib/probe/browser-audit.ts` 的 `buildContrastAuditScript`（唯一源）、`tools/drivers/explore-session.ts`、`probes/browser-visual/cdp-probe.ts`、`checks/lanes/ui-scene.entry.ts`。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded
```

修复前：车道在对比度步骤抛 `__name is not defined`（或 `checkedCount=0` 断言失败）；构建器自检直接可见：

```sh
pnpm exec tsx -e "const m=await import('./tools/lib/probe/browser-audit.ts');console.log((m.buildContrastAuditScript({}).match(/__name/g)||[]).length)"
```

修复前输出 `2`（`parseCssColor` 内层 `clamp255` 与 `relativeLuminance` 内层 `linearize` 各一处），修复后 `0`。

## 根因与证据

`buildContrastAuditScript` 用 `${parseCssColor.toString()}` 等把**纯函数源码**拼进页面 IIFE。`.toString()` 拿到的是**转译后**源码：tsx（esbuild `keepNames`）会给**具名内层函数**包一层 `__name(fn, "name")`，而页面上下文没有该 helper ⇒ 整段脚本 `ReferenceError`。

`.mjs` 时代同文件在 Node 里**零转译**加载，`.toString()` 是原始源码，故从未暴露；`.ts` 迁移只改了扩展名与加载器，函数形态原样保留 ⇒ 缺陷在迁移那刻生效。

补充事实（决定了守卫该放哪）：该 helper **在 vitest 下复现不出**（vite 的 transform 不注入），所以纯 spec 断言"脚本不含 `__name`"在 vitest 环境是空转——判据必须落在构建期运行时。

## 失败类与同类排查

- 失败类：#6 工具链/加载器（转译改变序列化源码）、#11 探索→下沉（守卫假绿）。
- 同类排查：本仓对函数做 `.toString()` 序列化的点只有 `buildContrastAuditScript` 一处（`grep -rn "\.toString()" tools/ checks/ probes/` 其余命中的是 `chunk.toString()`/`NativeDate` 等非函数序列化）；其余 4 个脚本构建器（overflow / scrollTrap / containerClip / pinClock）是纯字面量模板，实测 `__name=0`。

## 修复方案与范围

1. `browser-audit.ts`：把两处具名内层函数（`clamp255`、`linearize`）改成**内联算式**，从根上不再产生被包装的具名函数；新增导出 `assertNoTranspilerHelpers(source, label)` 并在 `buildContrastAuditScript` 返回前 fail-loud（把页面里的 `ReferenceError` 变成调用方可见的明确错误）。
2. `tests/tools/browser-audit.spec.ts`：断言该守卫对注入 `__name`/`__publicField` 的字符串抛错、对干净源码放行，并断言 5 个构建器产物不含任何转译器 helper。

零 `vendor/dsh/` 改动。

## 已修判定

- `buildContrastAuditScript({})` 产物含 `__name`/`__publicField` **0** 处；
- `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded` ALL PASS，且车道日志里亮/暗对比度步骤 `checkedCount > 0`；
- `npx vitest run tests/tools/browser-audit.spec.ts` 全绿。

## 修复证据

- 改动面：`tools/lib/probe/browser-audit.ts`、`tests/tools/browser-audit.spec.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded`
- 提交：commit d76e6c2f

红 = 车道在对比度步骤抛 `ReferenceError: __name is not defined`（页内 checkedCount=0）；绿 = 同档 ALL PASS，且 cdp-probe 亮/暗对比度 `checkedCount > 0`。'
