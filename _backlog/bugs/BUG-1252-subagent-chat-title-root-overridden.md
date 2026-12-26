---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1252：subagent-chat-title 把所有 subagentchat 页签（含根会话）都改名：根会话显示「成员对话」

> 严重级别：P1（判据过宽：根会话的 subagentchat 页签本应显示 displayTitle，现被说成“成员对话”）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`subagent-chat-title.tsx:118` 的 title slot 覆盖所有 upstream subagentchat 页签，包括 root-session chat（`sessionChatAddress`）。它的 fallback 只读 `row.title` 且不回退 vendor 的 `summary.displayTitle` → 根会话（byId 只有 displayTitle）显示「成员对话 / Member chat」而不是 session 标题。

## 运行面

client 右栏 subagentchat 标题裁制。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-chrome/vitest.tmp.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-chrome/subagent-title-confirm.spec.ts --reporter=verbose
# TITLE= "成员对话" for address dsh-resource://subagentchat/session/s-root with byId {displayTitle:'company-workspace'}
```

## 根因与证据

- `packages/company-pack/src/client/ux/subagent-chat-title.tsx:118`：只读 row.title、覆盖 root-session chat。
- vendor `ui-subagent/src/client/sidebar-chat/index.tsx:295-299`：原生按 `summary.displayTitle`。

## 失败类与同类排查

失败类 9（标题 fallback 缺 displayTitle / 覆盖面过宽）。去重：无。

## 最低层下沉

client 纯函数/SSR。载体：`tests/client/ux/subagent-chat-title*.spec.ts`。

## 修复方案与范围

根会话（sessionChatAddress）不做覆盖 / 标题回退 displayTitle；补用例。

## 已修判定

root address + displayTitle → 显示 session 标题，不显示成员对话。
