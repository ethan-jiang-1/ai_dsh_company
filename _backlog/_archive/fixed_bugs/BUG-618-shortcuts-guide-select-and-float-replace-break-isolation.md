---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-618：`Alt+Shift+1/2/3` 快捷键穿透 `standard`/工坊隔离、浮窗/分屏点「今日案头」近期终稿毁窗、`sidebar.right.tab.guide` 误困 `standard` 会话

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `34644c26`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **快捷键越界打开公司页签**：在非公司 `standard` 会话或内嵌工坊会话按下 `Alt+Shift+1 / 2 / 3` 时，右栏强行弹出梦之队「作战室」或「档案室」；
2. **浮窗/分屏打开近期终稿反毁本窗**：在 DockKit 浮窗或第二分屏中的「今日案头」点击近期已出成品，直接用全局 `sidebarRight.openResource` 在主停靠栏打开文件并随即调 `tab.actions.close?.()` 把当前浮窗/分屏关掉；
3. **HQ 打开或未水合时 `standard` 指南卡死在公司中性兜底页**：`sidebar.right.tab.guide` 的 `select` 在 `sidebarRight.mounted === undefined`（打开 HQ 时上游显式置空）或预设尚在加载时返回 `true`，把 `standard` 会话永久卡在 `.wk-guide-neutral` 而非退让给 DSH 0.2.2 原生 `GuideBody`。

## 运行面

`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/client/ux/company-guide.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts
```

1. 真 Chromium 实测（`explore.mjs`）：在 `Standard 隔离工具卡验证` 会话焦点处按 `Alt+Shift+1`，实测 `standardShortcutLeak: { opsTabVisible: true }`，右栏强行弹出「作战室 / 本案现场」；
2. 审读 `company-guide.tsx:304-311` 与 `register-s2-ux.ts:110-116`：未优先使用 `tab.actions.openResource(..., { replaceTab: true })`，且 `mounted === undefined` 直接返回 `true`。

## 根因与证据

1. `company-triggers-shortcuts.ts:162-182,220-237` 全局注册了 `Alt+Shift+1/2/3` 但未校验当前会话预设是否为公司角色或工坊会话；
2. `vendor/dsh/packages/client/ui-sidebar-right/src/client/tabs/files/FilesBody.tsx:47-48` 在同窗格原位替换打开资源走 `tab.actions.openResource(address, { replaceTab: true })`，而 `company-guide.tsx:306-308` 绕回全局 `openFinal` 后硬调用 `tab.actions.close?.()`；
3. `register-s2-ux.ts:110-116` 当 `sidebarRight.mounted` 为 `undefined` 时返回 `true`，而 `GuideBody.tsx` 不订阅 `sessions.list`/`mounted` 变更导致锁死。

## 失败类与同类排查

- 失败类：#2 槽位注册隔离 + #9 client 交互与导航（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局检查其他 `registerWaveS2Ux` 入口（`@` 补全已门控，`MotionCommandDock` 已门控）；仅快捷键注册、Guide `select` 与 `company-guide.tsx` 终稿打开处缺口。

## 修复方案与范围

- `company-triggers-shortcuts.ts` + `register-s2-ux.ts`：新增 `canOpen?: () => boolean` 门控（检查当前活跃会话为非工坊的公司角色会话），拦截 `standard`/工坊内的 `Alt+Shift+1/2/3`；
- `company-guide.tsx:304-311`：若当前 `tab.actions.openResource` 可用，直接调用 `tab.actions.openResource(sessionFileAddress(sessionId, item.path), { replaceTab: true })` 在当前浮窗/分屏原位替换；仅在缺失该动作时退回 `openFinal` + `close?.()`；
- `register-s2-ux.ts:110-116`：`select` 在 `mounted.getSnapshot()` 为 `undefined` 时进一步回看当前 `mainView` 会话预设，若明确为非公司 `standard` 或工坊会话则返回 `null` 让渡给原生 `GuideBody`（保留零会话空壳默认显示今日案头以不破坏既有空壳体验与金样）；
- `tests/client/ux/{company-triggers-shortcuts,company-guide,register-s2-ux}.spec.ts`：新增 `BUG-618` 守卫；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` 全绿（先红后绿）；
- 真 Chromium 实测在 `standard` 会话按 `Alt+Shift+1` 不再弹出「作战室」。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/ui/DelegationCard.tsx`、`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/lib/presence/tool-card.ts`、`tests/client/ui/delegation-card.spec.ts`、`tests/client/ui/team-tool-card.spec.ts`、`tests/client/ux/company-guide.spec.ts`、`tests/client/ux/company-triggers-shortcuts.spec.ts`、`tests/client/ux/register-s2-ux.spec.ts`
- 红：新增 `DelegationCard` 异步激活、`TeamToolCard` 跨 `standard` 隔离与结构化 `wait_agent`/超时解析、`CompanyGuideHub` 替换切页与快捷建门控负例后，实跑 `delegation-card`/`team-tool-card`/`company-triggers-shortcuts`/`company-guide`/`register-s2-ux` 失败（含 Chromium 实测委派完成卡片误标已交稿），实跑 5 档失败（`npx vitest run tests/client/ui/delegation-card.spec.ts tests/client/ui/team-tool-card.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts`）
- 绿：拆出 `dispatched` 蓝态、`isCompanySession` 隔离、结构化回执/超时降级、`canOpen` 门控与 `replaceTab` 后，7 档 87 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ui/delegation-card.spec.ts tests/client/ui/team-tool-card.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 34644c26
