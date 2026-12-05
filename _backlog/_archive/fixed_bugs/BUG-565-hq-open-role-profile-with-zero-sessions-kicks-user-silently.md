---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-565：零会话时在 HQ 点击「查看档案」或零工作区点「以此角色开会」直接踢出总部并静默吞错

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit ec0487e5
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
1. 当工作区尚无活跃主会话（例如全新隔离环境 0 会话，或全部会话均已归档停在空白 Hero）时，用户打开「梦之队总部（HQ）」并在高管墙点击任意高管的**「查看档案」（`openRoleProfile`）**：HQ 面板立刻关闭（`layout.selectPanel(null)`），右栏因无挂载会话在 1500ms 后超时抛 `Error('sidebarRight: session surface mount timeout')`，而调用未传 `onError` 导致异常被静默吞掉——用户被踢回空屏且既无 Toast 提示也未打开档案。
2. 当系统尚无任何工作区（0 workspaces）时，在 HQ 点击**「以此角色开会」（`startRoleSession`）**同样先关掉 HQ 再调 `uiWorkspace.startSession(undefined, ...)`，因 `target === undefined` 且 `initializeDraft === false` 直接静默清空主视图。

影响面：`client`（`CompanyHqPage` 高管墙、`register-s3-ux.ts`）。

## 运行面
`client`（`packages/company-pack/src/client/ux/register-s3-ux.ts`）。

## 复现
```sh
mkdir -p runtime/tmp/repro-565 && cat <<'EOF' > runtime/tmp/repro-565/vitest.config.ts
import { defineConfig, mergeConfig } from 'vitest/config'
import base from '../../../vitest.config.ts'
export default mergeConfig(base, defineConfig({ test: { include: ['runtime/tmp/repro-565/*.spec.ts'] } }))
EOF
cat <<'EOF' > runtime/tmp/repro-565/check.spec.ts
// @vitest-environment happy-dom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { createStartupStore } from '../../../packages/company-pack/src/client/startup/startup-store.ts'
import { createCompanySlotRuntime } from '../../../tests/support/company-slot-runtime.ts'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/wiring/attention-registry.ts'
describe('BUG-565', () => {
  it('fails: stays in HQ or opens profile instead of closing HQ silently', async () => {
    const harness = await createCompanySlotRuntime('zh')
    const selectedPanels: Array<string | null> = []
    let openResCalls = 0
    harness.provideLayout(p => { selectedPanels.push(p) })
    harness.ctx.provide('uiWorkspace', { startSession: () => {}, openSession: () => {} } as never)
    harness.provideSidebarRight({ initialMounted: undefined, onOpenResource: () => { openResCalls += 1 } })
    harness.remote.provideNamespaces({
      session: { follow: async function* () {} },
      workspaceFiles: { read: async () => ({ ok: true, value: { text: '', eof: true } }) },
      commands: { execute: async () => ({ ok: true }) },
    })
    await harness.runtime.declare({ 'sidebar.panellist': { kind: 'list', scope: 'root' }, main: { kind: 'keyed', scope: 'root' } } as never)
    await harness.mountPlugin((ctx) => {
      registerWaveS3Ux(ctx, { attention: createAttentionRegistry(), startupStore: createStartupStore() })
    })
    const entry = harness.slotEntries('main').find(e => e.options.key === 'dsh-company-pack/hq')!
    ;(entry.inject!() as { openRoleProfile: (r: string) => void }).openRoleProfile('ceo')
    await act(async () => { await new Promise(r => setTimeout(r, 1700)) })
    try { expect(openResCalls).toBeGreaterThan(0) } finally { await harness.dispose() }
  })
})
EOF
npx vitest run --config runtime/tmp/repro-565/vitest.config.ts runtime/tmp/repro-565/check.spec.ts
RC=$?; rm -rf runtime/tmp/repro-565; exit $RC
```

关键输出（exit 1）：
```text
AssertionError: expected 0 to be greater than 0
```
（且 `selectedPanels` 为 `[null]`，HQ 被直接关闭且无任何错误提示。）

## 根因与证据
1. `packages/company-pack/src/client/ux/register-s3-ux.ts:150-156` 的 `openRoleProfile` 未检查是否存在可挂载的会话或先起草稿会话，直接把 `returnToChat`（`selectPanel(null)`）传给 `openOnSessionSurface`，且未传 `onError`（对比 `register-s1-ux.ts:143-146` 已接 `toastSource.notify`）。
2. `register-s3-ux.ts:146-149` 的 `startRoleSession` 同样在未确认工作区存在前即执行 `selectPanel(null)`（上游 `ui-workspace/src/client/navigation.ts:338-345` 在 `initializeDraft === false` 时仅 `clearMain()` 不弹 Toast）。

## 失败类与同类排查
- 失败类：#9 Client UI / 零会话与错误静默吞没（`tests/failure-classes.md`）。
- 同类排查：`register-s3-ux.ts:162-166`（`openMotion`）与 `175-179`（`openFinal`）同样调用 `openOnSessionSurface` 却未传 `onError`。

## 修复方案与范围
- 在 `register-s3-ux.ts` 为 `openOnSessionSurface` 统一接入 `toastSource` `onError` 提示；当 0 会话或 0 工作区时阻止无意义关闭 HQ 并给出明确引导提示（或先确认会话/工作区可用再关闭 HQ）。
- 在 `tests/client/ux/company-hq.spec.ts` 新增 0 会话调用 `openRoleProfile` 的断言。
- 不改 `vendor/dsh/`。

## 已修判定
在 0 会话下从 HQ 点击「查看档案」或 0 工作区点「以此角色开会」时，不再把用户静默踢出总部到空白页，而是停留在 HQ 并给出明确可读的引导 Toast（或成功开出目标会话）。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/index.ts`
- 红：`pnpm test tests/client/ux/company-hq.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/company-hq.spec.ts`（修复后同命令实跑通过）
- 提交：commit ec0487e5
