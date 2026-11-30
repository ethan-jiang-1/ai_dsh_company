---
status: 已修
severity: P2
opened: 2026-11-28
---

# BUG-410：冷启动未打开的历史会话在 HQ 总览显示工作区目录名，与左侧栏「未命名」口径不一致

> 严重级别：P2（展示不一致：冷启动打开总部总览时，尚未水合标题的非空白历史会话在左侧栏显示「未命名」，在 HQ「公司会话」列表却回退显示工作区目录名 `company-workspace`）｜发现：2026-11-28｜状态：已修（`acbeb827` / `a586b619`）｜审查：独立只读盲审两轮通过（`cb8cce44-b1f2-40a6-84de-e920b6427d70`，0 阻断）｜留痕：Note [2026-11-28-flagship-ux-ui-dsh-showcase.md](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)

## 症状

实图 `runtime/tmp/flagship-ux-evidence/03-hq-executives-1440.png` 中，左侧工作区会话列表将该历史会话显示为 `未命名`，同屏 HQ「公司会话」第一行却显示为 **`company-workspace`**（工作区目录名），点进会话水合后才变成真实标题。

## 运行面

- **面 = client**：
  - [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx#L716-L739)
  - [locales.ts](../../../packages/company-pack/src/client/locales.ts)

## 复现

```sh
pnpm test tests/client/ux/company-hq.spec.ts
```

向 `CompanyHqPage` 传入 `blank: false`、`title: undefined`、`displayTitle: 'company-workspace'`、`cwd: '/tmp/company-workspace'` 的冷启动会话快照时，旧实现渲染出 `company-workspace` 而非本地化「未命名会话」。

## 根因与证据

- 上游 `SessionSummary` 契约（`vendor/dsh/packages/api/session-controller/src/client/sessions/service.ts:29-33`）明确：`title` 为持久化标题（未水合时缺席），而 `displayTitle` 的兜底链为 `durable title → project basename → session id`；左侧栏 `Rows.tsx:48-49` 按 `blank ? 新会话 : (title || 未命名)` 渲染，绝不用目录名充当会话名。
- [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx#L719-L726) 先读 `displayTitle`，且 `isPlaceholderBlank` 仅在 `item.blank === true` 时过滤目录名，导致 `blank: false` 的冷启动未命名会话直接落出 `company-workspace` 或裸 `sessionId`。

## 失败类与同类排查

- **失败类**：对上游 `SessionSummary.displayTitle` 兜底链理解不全，把目录名/ID 占位当成真实标题。
- **同类排查**：同时核对 `item.projectionValues?.agentPreset` 与 `projectionsBySession[item.id]?.values.agentPreset` 双来源兜底，确保冷态快照自带 `projectionValues` 时也能正确渲染角色色标；zh/en 双语新增 `hq.sessionUnnamed` / `hq.sessionUnnamedRole`。

## 已修判定

- 同一条命令 `pnpm test tests/client/ux/company-hq.spec.ts` 修前红、修后绿；
- `blank: false` 且无真实标题（`title` 缺席且 `displayTitle` 为工作区目录名或 `sessionId`）的会话渲染为本地化「未命名会话 / `{role} 未命名会话`」（en：`Untitled session / {role} untitled session`），不再露出目录名 `company-workspace` 或裸 session id；有真实标题或 `blank: true` 场景均保持原行为不变，en 零 CJK。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/ux/company-hq.spec.ts`。
- 红：先加 `BUG-410` 冷启动目录名过滤负例测试后实跑 `pnpm test tests/client/ux/company-hq.spec.ts` → `2 failed | 15 passed (17)`（冷态历史会话仍渲染 `company-workspace`）；首轮独立盲审检出 B2 后补齐「用户显式命名持久化 `title: 'company-workspace'`」边界测试复跑 `pnpm test tests/client/ux/company-hq.spec.ts` → `1 failed | 16 passed (17)`（真实持久化标题被误抹为「未命名会话」）。
- 绿：严格对齐上游 `SessionSummary.title`/`displayTitle` 与 `tree.ts` 契约（`blank=true` 恒显新会话、`blank=false` 无条件信任非空持久化 `title`、仅对 `displayTitle` 兜底过滤目录名与裸 ID，并新增 `zh`/`en` 键 `hq.sessionUnnamed` / `hq.sessionUnnamedRole`）后复跑 `pnpm test tests/client/ux/company-hq.spec.ts` → `17 passed (17)`（首修 `acbeb827`，B2 清零 `a586b619`）；官方车道 `ui-scene.entry.mjs --isolated --expected --audit-layout` 重拍 `03-hq-executives-1440.png` 与满数据实拍冷态断言 `coldHqShowsWorkspaceBasename: false`（显示「未命名会话」）全绿。
- 提交：commit a586b619
