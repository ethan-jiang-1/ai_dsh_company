---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-438：跨会话待办历史扫描 `historyCandidates` 未过滤已归档会话，点击「进入会话」触发 `clearArchivedCurrent` 踢出空白屏

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

当用户归档了一条仍含未结审批或定时问询（或在 `BUG-432` 未修前含任意已答问询）的会话后，HQ「需要你拍板」、顶栏 `待办 N`、底部 `待批 N` 与 `MotionCommandDock` 仍永久列出该已归档会话的待办项。用户点击 HQ 中的「进入会话」后，HQ 关闭并试图打开该归档会话，随即被上游 `ui-workspace` 的 `clearArchivedCurrent()` 踢出到空白无会话界面，用户既看不到会话也无法消账。

## 运行面

`client`（`attention-history.ts`、`company-hq.tsx`、`attention-source.ts`、`AttentionTab.tsx`）。

## 复现

```sh
git grep -n "historyCandidates(" packages/company-pack/src/client/
```

核查 `packages/company-pack/src/client/presence/attention-history.ts:168-188` 可见仅过滤 `id !== currentSessionId && origin !== 'subagent' && cwd === currentCwd`，未接收或过滤 `archivedSessionIds`。

## 根因与证据

1. `packages/company-pack/src/client/presence/attention-history.ts:168-188` 未过滤 `archivedSessionIds`（以及 HQ 内嵌培养会话 `knownCultivationIds`）。
2. `packages/company-pack/src/client/ux/company-hq.tsx:668` 已在 `line 602` 持有 `archivedSet` 与 `line 607` 持有 `knownCultivationIds`，却仍把未过滤的 `byId` 传入 `historyCandidates`。
3. `packages/company-pack/src/client/wiring/attention-source.ts:74`（`client/index.ts:158-167`）与 `packages/company-pack/src/client/tabs/AttentionTab.tsx:179` 同样未排除 `archivedSessionIds`。
4. 核对 `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:413, 484-498`：`openSession(archivedId)` 后 `clearArchivedCurrent()` 检测到当前会话在 `archivedSessionIds` 中会立即调用 `clearMain()` 清空主视图。

## 失败类与同类排查

- 失败类：**已归档会话过滤遗漏（与 BUG-415 同族漏网点）**。
- 同类排查：`session-chrome.tsx` 与 `company-hq.tsx` 的 `sessionList` 在 BUG-415 已过滤 `archivedSessionIds`，但跨会话待办历史扫描链路三处均未同步过滤。

## 修复方案与范围

- 为 `historyCandidates` 增加可选 `excludeIds?: ReadonlySet<string>` 参数，在 `company-hq.tsx`、`attention-source.ts`（接入 `workspaces` 服务订阅 `archivedSessionIds`）与 `AttentionTab.tsx` 统一传入 `archivedSessionIds`（HQ 同时排除 `knownCultivationIds`）；
- 在 `tests/client/wiring/` 与 `tests/client/ux/company-hq.spec.ts` 增加归档会话不进跨会话待办回归。
- 零改 `vendor/dsh/`。

## 已修判定

- 归档含未决问询/审批的会话后，HQ「需要你拍板」、顶栏 `待办`、底部 `待批` 与 `AttentionTab` 均不再展示该归档会话项。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/attention-source.ts`
- 红：若 `attention-source` / `AttentionTab` 未接 `workspacesList.archivedSessionIds` 排除已归档会话，运行 `npx vitest run tests/client/wiring/attention-source.spec.ts` 中 `BUG-438` 用例红
- 绿：全链路排除 `archivedSessionIds` 后，同一命令 `npx vitest run tests/client/wiring/attention-source.spec.ts` 全绿
- 提交：commit 45b3d56c
