---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1252：subagent-chat-title 把所有 subagentchat 页签（含根会话）都改名：根会话显示「成员对话」

> 严重级别：P1（判据过宽：根会话的 subagentchat 页签本应显示 displayTitle，现被说成“成员对话”）｜发现：2026-12-27｜状态：已修（5518851e）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 5518851e → 483b0388 复验）— PASS（首轮 1 blocker：1253 真实 DOM 结构；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 5518851eda7bee84f94e80a30701658742d4722d

## 症状

`subagent-chat-title.tsx:118` 的 title slot 覆盖所有 upstream subagentchat 页签，包括 root-session chat（`sessionChatAddress`）。它的 fallback 只读 `row.title` 且不回退 vendor 的 `summary.displayTitle` → 根会话（byId 只有 displayTitle）显示「成员对话 / Member chat」而不是 session 标题。

## 运行面

client 右栏 subagentchat 标题裁制。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/subagent-chat-title.spec.ts -t "BUG-1252" --reporter=verbose
# 修复前（红）：根会话地址 + displayTitle 显示「成员对话」；修复后（绿）：显示 session 标题，子代理缺 label/title 回退 displayTitle。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/subagent-chat-title.tsx`、`tests/client/ux/subagent-chat-title.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1252 的回归测试）运行 `npx vitest run tests/client/ux/subagent-chat-title.spec.ts -t "BUG-1252"` 实测 1 failed | 5 skipped (6)（root sessionChatAddress 显示「成员对话」）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/subagent-chat-title.spec.ts -t "BUG-1252"` 实测 1 passed | 5 skipped (6)；同批 5 套 53 用例、typecheck/lint/dup 绿。
- 提交：commit 5518851e
- 首修 5518851e；1253 盲审 blocker 后最终提交 483b0388。
