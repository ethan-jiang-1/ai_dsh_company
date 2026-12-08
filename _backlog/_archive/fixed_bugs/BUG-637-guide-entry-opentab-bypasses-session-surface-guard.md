---
status: 已修
severity: P1
opened: 2026-12-08
---

# BUG-637：右栏指南入口（War Room / Archives 卡片）的 `openTab` 绕过 `openOnSessionSurface` 守卫 ⇒ 无会话面时点击抛未捕获错误、页签不打开

> 严重级别：P1（用户可见：点卡片没反应 + 控制台未捕获 pageerror）｜发现：2026-12-08｜状态：已修｜审查：agent — 守卫红→绿 + 探索扫描定位
>
> **场景**：右栏「今日案头」指南里点「作战室 / 档案室」卡片；`sidebarRight.mounted` 为 `undefined` 的时段（HQ 面板占位、刚切回会话、切换中的过渡帧）就会命中。

> **留痕**：commit `34dd2a74`（指南入口 openTab 补守卫）

## 症状

`pageerror: sidebarRight: no session surface is mounted`（未捕获，React 点击处理器内抛出），页签不打开；同一时刻点 `...`/`+` 等其它入口却可能正常。

探索扫描里一次命中 3 处（`ops-1024x500` / `ops-390x844` / `ops-dark` 三个采样点共用同一交互序列：HQ → 返回会话 → 立刻点指南卡片）。

## 运行面

`packages/company-pack/src/client/tabs/company-tab-registration.ts`（`sidebar.right.tab.guide.entry` 注入的 `openTab`）、`packages/company-pack/src/client/ux/company-guide.tsx`（`openEntry`）、`packages/company-pack/src/client/contract/sidebar-right-guard.ts`（既有守卫）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
# 打开实例 → 进「梦之队总部」→ 点回任一公司会话 → 立刻点右栏指南卡片「作战室」
```

## 根因与证据

本仓对右栏打开有统一守卫（`sidebar-right-guard.ts`，BUG-393）：`mounted === undefined` 时先 `returnToMain()`、再一次性等 `mounted` 就绪（1.5s 超时），异常走 `onError`。

九个调用点里八个已走守卫（`register-s1/s2/s3-ux.ts`、`context-wiring.ts`、`company-triggers-shortcuts.ts`、`company-tab-registration.ts:114/119`），**只有指南入口这一处漏了**：

```ts
// company-tab-registration.ts（修复前）
const openTab = (kind: string): void => { scoped.sidebarRight.openTab(kind) }
```

它被 `scoped.slots.inject('sidebar.right.tab.guide.entry', …)` 注入给 `CompanyGuideHub`，用户点卡片 → `tab.actions.openTab(kind, { replaceTab: true })` → 上游 `sidebarRight.openTab` 在 `mounted === undefined` 时**直接 throw**（`service.ts`「no session surface is mounted」），异常从 React 点击处理器冒出成 pageerror。

旁证：`openEntry` 里的另一半 `safeCloseTab(tab)` 已做异常兜底，说明作者意识到 close 会抛，却漏了 open。

## 失败类与同类排查

- 失败类：#2 client UI/右栏生命周期（守卫遗漏）、#6 工具链（探索扫描才发现）。
- 同类排查：`grep -rn "sidebarRight\.\(openTab\|openResource\)" packages/company-pack/src/client` 逐点核对——其余八处均在 `openOnSessionSurface` 或 `safeTry` 内；`TasksPanel`/`company-tabs` 命中的只是注释。

## 修复方案与范围

`company-tab-registration.ts`：`openTab` 改走 `openOnSessionSurface(scoped.sidebarRight, data.returnToMain, () => { scoped.sidebarRight.openTab(kind) })`（与 `openFinal`/`openMotion` 同形）。零 `vendor/dsh/` 改动。

## 已修判定

- 在册复现序列下不再出现 `sidebarRight: no session surface is mounted` pageerror，且指南卡片在无会话面时也能在 1.5s 内打开页签（或走 `returnToMain` 后打开）；
- `ui-scene --isolated --seeded` / `--audit-layout --slash-check` 仍 ALL PASS；
- 新增具名守卫断言"指南入口注入的 openTab 走守卫"。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`tests/client/tabs/company-tab-registration.spec.ts`
- 红：`npx vitest run tests/client/tabs/company-tab-registration.spec.ts`
- 绿：`npx vitest run tests/client/tabs/company-tab-registration.spec.ts`
- 提交：commit 34dd2a74

红 = 把 `openTab` 改回裸调用后新用例立刻红（`expected "vi.fn()" to not be called at all, but actually been called 1 times`，
即"无会话面也直接开、且真实服务在该状态抛 `no session surface is mounted`"）；绿 = 同档 10/10 通过，
`openTab` 在 mounted 就绪后只被调用一次。
真浏览器侧证据 = 探索扫描在「HQ → 返回会话 → 立刻点指南卡片」序列上命中
`pageerror: sidebarRight: no session surface is mounted`（本批修复前的扫描日志）。
