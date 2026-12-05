---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-564：`StrategyPanel` 在原 `wiki` 为 `null` 且保存失败后点「恢复自动」，输入框仍滞留失败草稿

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit d5df99ea
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
当项目策略 `settings.wiki` 原为 `null`（「自动」）时，若用户在 `wiki` 输入框填入路径（如 `/bad/wiki/path`）并失焦/回车触发保存失败（例如处于停写态或远端命令报错），面板提示保存失败并保留输入框内容。此时用户点击**「恢复自动（三项都不约束）」**（`reset`）且重置成功，错误条确实清除，但 **`wiki` 输入框依然残留 `/bad/wiki/path` 未清回空白**；此后用户不小心聚焦再失焦会静默重提交 `/bad/wiki/path`。

影响面：`client`（`StrategyPanel` 位于 HQ 启动策略页签）。

## 运行面
`client`（`packages/company-pack/src/client/startup/StrategyPanel.tsx`）。

## 复现
```sh
mkdir -p runtime/tmp/repro-564 && cat <<'EOF' > runtime/tmp/repro-564/vitest.config.ts
import { defineConfig, mergeConfig } from 'vitest/config'
import base from '../../../vitest.config.ts'
export default mergeConfig(base, defineConfig({ test: { include: ['runtime/tmp/repro-564/*.spec.ts'] } }))
EOF
cat <<'EOF' > runtime/tmp/repro-564/check.spec.ts
// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { StrategyPanel } from '../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { createStartupStore } from '../../../packages/company-pack/src/client/startup/startup-store.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { translateWithLocaleRuntime } from '../../../tests/support/company-slot-runtime.ts'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
describe('BUG-564', () => {
  it('fails: draft clears to empty string after reset', async () => {
    const store = createStartupStore({ loaded: true, settings: EMPTY_STARTUP_SETTINGS, options: EMPTY_STARTUP_OPTIONS })
    const host = document.createElement('div'); document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(StrategyPanel, {
        sessionId: 's1', store, load: async () => {},
        save: async () => ({ ok: false, message: 'Write blocked' }),
        reset: async () => { store.apply({ ...EMPTY_STARTUP_SETTINGS }, { ...EMPTY_STARTUP_OPTIONS }); return { ok: true } },
        floatTab: () => {}, unfloatTab: () => {},
        useTabInfo: () => ({ tab: { id: 't1', contentId: 'dsh-company-pack/strategy' }, layout: 'dock' }),
        t: translateWithLocaleRuntime(zh),
      } as never))
    })
    const input = host.querySelector('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '/bad/wiki/path')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    await act(async () => { (host.querySelector('.wk-strategy-reset') as HTMLButtonElement).click() })
    try { expect(input.value).toBe('') } finally { act(() => root.unmount()); host.remove() }
  })
})
EOF
npx vitest run --config runtime/tmp/repro-564/vitest.config.ts runtime/tmp/repro-564/check.spec.ts
RC=$?; rm -rf runtime/tmp/repro-564; exit $RC
```

关键输出（exit 1）：
```text
AssertionError: expected '/bad/wiki/path' to be '' // Object.is equality
```

## 根因与证据
1. `packages/company-pack/src/client/startup/StrategyPanel.tsx:96-103` 的 `StrategyRow` 仅在 `if (row.value !== synced)` 时刷新 `draft`。
2. 当原 `row.value === null` 且保存失败时，store 里的 `row.value` 未变（仍为 `null`），`synced` 也仍是 `null`；随后点击「恢复自动」成功重置回 `wiki: null` 时，`row.value !== synced`（`null !== null`）为 `false`，导致受控 `draft` 永不清空。

## 失败类与同类排查
- 失败类：#9 Client UI / 表单状态恢复（`tests/failure-classes.md`）。
- 同类排查：`StrategyPanel.tsx:164-179` 单个清除钮仅在 `row.value !== null` 时显示，仅「恢复自动」可在 `row.value === null` 时触发重置。

## 修复方案与范围
- 在 `StrategyPanel.tsx` 每次 `reset()` 成功后递增一个 `resetNonce` 传给 `StrategyRow`（或由回调同步清空 `draft`），使 `StrategyRow` 无条件将 `draft` 对齐为 `row.value ?? ''`。
- 在 `tests/client/startup/strategy-panel.spec.ts` 补 `wiki: null` 保存失败后点「恢复自动」清空输入框的回归测试。
- 不改 `vendor/dsh/`。

## 已修判定
无论 `settings.wiki` 原值为何，保存失败后点击「恢复自动」并成功后，`wiki` 输入框立即恢复为空且再次失焦不会重提交失败草稿。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyPanel.tsx`
- 红：`pnpm test tests/client/startup/strategy-panel.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/startup/strategy-panel.spec.ts`（修复后同命令实跑通过）
- 提交：commit d5df99ea
