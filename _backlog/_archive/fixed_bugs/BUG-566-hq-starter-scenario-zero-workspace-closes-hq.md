---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-566：零工作区时 HQ「试用此场景」先关总部再报错，首屏示范入口把用户丢回空白起手页

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 127ea86a
>
> 审查：agent — 随本批独立只读复审（policy §P5）

## 症状

1. 全新环境（本机无工作区选择 / 无 `localStorage` 的工作区记忆）打开 Web UI，侧栏「梦之队总部」仍可进入，HQ 总览底部「快速发起示范场景」三张卡片的**「试用此场景」按钮全部可点、没有禁用态**。
2. 点任意一个「试用此场景」：HQ 立刻关闭，主区回到冷启动 Hero（`选择工作区 / 选择一个工作区开始`），只在顶部留一条原生 Toast「**新建会话失败：请先选择工作区**」。用户既没看到 HQ 的后续引导，也没被带到选工作区的位置；刚才浏览的 HQ 位置、阅读上下文全部丢失。
3. 同一屏的「以此角色开会 / 查看档案」在 BUG-565 已修成“留在 HQ + 可读 Toast”，只有「试用此场景」这条入口仍走旧的“先关面板再调用”路径，形成同屏三按钮行为不一致：两个安全，一个把人踢走。

影响面：`client`（HQ 总览「快速发起示范场景」→ `startStarterMotion`）。

## 运行面

`client`（`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

冷启动浏览器上下文（无工作区记忆）→ 点侧栏「梦之队总部」→ 在「快速发起示范场景」点第一个「试用此场景」。

```text
1. 新开无痕上下文访问观察窗 URL（冷启动为「选择一个工作区开始」）。
2. 点侧栏「梦之队总部」→ 等 HQ 总览渲染 → 滚到底部「快速发起示范场景」。
3. 点第一张卡片的「试用此场景」。
实际：HQ 关闭回冷启动 Hero，顶部 Toast「新建会话失败：请先选择工作区」；按钮仍可再次点击。
期望：留在 HQ 并提示先选择工作区（或直接带用户去选工作区），不丢失 HQ 上下文。
```

Playwright 探针（本机脚本，未入库）：`runtime/uxprobe/12-zero-workspace.mjs`；截图 `runtime/uxprobe/shots/trunk-002-zero-ws-after-starter.png`（HQ 已关闭 + Toast 可见）。

## 根因与证据

1. `packages/company-pack/src/client/ux/register-s3-ux.ts` 的 `startStarterMotion`：
   ```ts
   startStarterMotion: (roleId: RoleId, prompt: string) => {
     scoped.layout.selectPanel(null)
     void scoped.uiWorkspace.startSession(undefined, { agentPreset: roleId, prompt, whenDraftExists: 'replace' })
   },
   ```
   与已修的 `startRoleSession` 不同：没有 `workspaceItemsOf(scoped)` 的零工作区前置守卫，也没有失败回执；先 `selectPanel(null)` 再调用，失败后 HQ 已不可恢复。
2. DSH 原生 `startSession(undefined, …)` 在无工作区时拒绝并 Toast「新建会话失败：请先选择工作区」（实测输出），说明失败发生在关闭 HQ 之后。
3. `company-hq.tsx` 渲染「试用此场景」时未看工作区数量，按钮无 `disabled`，因此用户能稳定撞上该路径。
4. 对照证据：同一场景点「以此角色开会」会留在 HQ 并提示（BUG-565 修复）；点「试用此场景」则被踢回 Hero。截图 `trunk-001-hq-zero-workspace.png` 是点击前的 HQ 状态。

## 失败类与同类排查

- 失败类：Client UI 组合接线 —— 可失败动作先关面板、缺前置守卫与错误回执（与 BUG-565 同族，但入口不同）。
- 同类扫描：`register-s3-ux.ts` 内所有 `selectPanel(null)` 调用点——`openSession`（有目标才调）、`startRoleSession`（已守卫）、`startStarterMotion`（本条未守卫）。`openMotion`/`openFinal` 走 `openOnSessionSurface` 且已带 `onError`。结论：本入口是遗漏点。
- 未覆盖轴：`startStarterMotion` 在有工作区时能否成功建会话/开跑，本次未验（不影响本条定性）。

## 修复方案与范围

- `startStarterMotion` 与 `startRoleSession` 对齐：先判零工作区 → `toastSource.notify(t('toast.roleSessionNeedWorkspace'))` 并留在 HQ；或由 HQ 在无工作区时把「试用此场景」置灰并给 tooltip。
- 关闭 HQ 的动作下沉到 `startSession` 成功之后（或失败时 `selectPanel(COMPANY_HQ_PANEL_ID)` 回滚），避免任何可失败路径先关面板。
- 补 `tests/client/ux/company-hq.spec.ts` 零工作区点击 starter 的断言：不调用 `selectPanel(null)`，有 Toast。
- 不改 `vendor/dsh/`。

## 已修判定

冷启动、未选工作区时从 HQ 点「试用此场景」：用户留在 HQ 并获得可读的“先选工作区”引导（或直接被带到工作区选择），不再回到空白 Hero；选了工作区后同一按钮能正常建会话并进入场景。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/register-s3-ux.ts`
- 红：`pnpm test tests/client/ux/company-hq.spec.ts`（回退 `startStarterMotion` 的零工作区守卫后实跑：starter 断言红）
- 绿：`pnpm test tests/client/ux/company-hq.spec.ts`（修复后同命令实跑通过）
- 提交：commit 127ea86a
