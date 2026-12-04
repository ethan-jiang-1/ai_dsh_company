---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-464：右栏 `OpsHub`（`company-ops`）点击跳转会话或成员未关闭 HQ 主面板覆盖层，导致用户以为跳转失效

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit d9edecdc

## 症状

与 HQ 总览页与悬浮卡片已接入 `selectPanel(null)`（跳转会话同时收起全屏 HQ 回到聊天主区）不同，当右栏 `company-ops` 页签在 HQ 打开状态下（例如浮出窗口或通过导航保留在旁侧时）被点击「进入会话 / 打开会话」或成员详情跳转时，`uiWorkspace.openSession(...)` 虽在后台切了主视图会话，但全屏 HQ 主面板（`layout.selectPanel(COMPANY_HQ_PANEL_ID)`）不会被关掉，屏幕仍被 HQ 遮盖，界面毫无视觉反馈。

## 运行面

`client`（`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/client/ux/company-turn-tail.tsx` 链路）。

## 复现

```sh
git grep -n -C 3 "openSession:" packages/company-pack/src/client/tabs/company-tab-registration.ts packages/company-pack/src/client/ux/register-s3-ux.ts
```

1. 对照 `packages/company-pack/src/client/ux/register-s3-ux.ts:133-135`：`openSession` 在调用 `scoped.uiWorkspace.openSession(sessionId)` 后紧跟 `scoped.layout.selectPanel(null)` 退出 HQ 遮罩。
2. 核对 `packages/company-pack/src/client/tabs/company-tab-registration.ts:77`：`TAB_REGISTRATIONS` 为 `company-ops` 注入的 `openSession` 仅调用 `scoped.uiWorkspace.openSession(sessionId)`，完全没有收起 `layout` 全局面板；且 `makeOpenMember`（`member-navigation.ts:31, 36`）及 `company-archive` 的 `openFinal`/`openMotion` 亦未与 `selectPanel(null)` 统一收口。

## 根因与证据

跨面板跳转动作散落在 `register-s3-ux.ts`、`register-s1-ux.ts`、`client/index.ts` 与 `company-tab-registration.ts` 多个注册文件中，后者的 `company-ops` 注册组没有接入 `layout.selectPanel(null)`（对比同一文件的 `openMemberAside` 已接入 `returnToMainFn`）。

## 失败类与同类排查

- 失败类：**多入口注册对全局面板遮罩清理遗漏（局部脱敏）**。
- 同类排查：`register-s3-ux.ts:133-151` 已覆盖 HQ 内部所有跳转；`client/index.ts:331-338` 已覆盖 `openMemberAside`；唯 `company-tab-registration.ts:77` `openSession` 与 `makeOpenMember` 漏接。

## 修复方案与范围

- 为 `company-tab-registration.ts` 接入可选的 `returnToMain`（`layout.selectPanel(null)`）包装，使 `company-ops` 的 `openSession`、`openMember` 与 `company-archive` 的资源跳转统一确保退出 HQ 全屏面板后再聚焦目标会话/右栏。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 HQ 开启状态下从浮出的 `company-ops` 页签点击任意会话的「进入会话」或「在场」成员，HQ 覆盖层立即关闭并展示对应主区会话；单测覆盖跳转调用 `selectPanel(null)` 红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/client/index.ts`
- 红：`company-ops` 的 `openSession`/`makeOpenMember` 与 `company-archive` 的 `openFinal`/`openMotion` 跳转未调 `returnToMain` 收起 HQ 遮罩，运行 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts tests/client/wiring/member-navigation.spec.ts` 中 `BUG-464` 用例红
- 绿：统一注入并调用 `returnToMain`（`layout.selectPanel(null)`）及 `openOnSessionSurface`，同一命令 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts tests/client/wiring/member-navigation.spec.ts` 全绿
- 提交：commit d9edecdc
