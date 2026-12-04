---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-458：`attention-history` 把合法的 0 事件空白根会话（`past cursor -1`）当成读盘失败并触发红色误报警

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 8e2a094c

## 症状

只要当前工作区存在任意一条尚未发送消息的空白公司根会话（0 事件，例如刚通过 `+` 创建的新草稿会话），打开右栏「公司作战室 → 待处理（`AttentionTab`）」或总部 HQ →「概览 → 待你拍板」时，页面顶部会持续出现红色报错横幅「读取 1 条未激活历史会话失败，待处理清单可能不完整」，且空态文案被迫降级为有界警示提示。

## 运行面

`client`（`packages/company-pack/src/client/presence/attention-history.ts`、`client/wiring/attention-source.ts`、`client/tabs/AttentionTab.tsx`、`client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n -C 5 "past cursor" packages/company-pack/src/client/presence/attention-history.ts vendor/dsh/packages/api/session-controller/src/history.ts
```

1. 核对 `vendor/dsh/packages/api/session-controller/src/history.ts:88-95`：当会话只有文件头、事件数组为空（0 事件）时，`sourceCursor = -1`，调用 `page({ address, throughSeq: Number.MAX_SAFE_INTEGER, maxMessages: 1 })` 必抛 `RemoteError('gateway/bad-request', 'session page through seq ... is past cursor -1')`。
2. 核对 `packages/company-pack/src/client/presence/attention-history.ts:40-43, 59-83, 120-139, 168-190`：`historyCandidates` 未排除 `blank: true` 会话；且 `cursorFromError` 使用 `/past cursor (\d+)/` 匹配正整数（不匹配 `-1`），随后第 72 行遇到 `cursor < 0` 或缺失直接返回 `undefined`，被 `readPendingAcrossSessions` 计为 `failed += 1`。

## 根因与证据

`attention-history.ts` 假定未激活历史会话至少有 `seq >= 0` 的事件，未处理 DSH 0 事件新会话的合法 `cursor === -1` 空流情形，将正常的 `past cursor -1` 响应错判成历史读取异常。

## 失败类与同类排查

- 失败类：**上游边界条件（0 事件空会话游标 `-1`）误判为 I/O 失败**。
- 同类排查：全局仅 `attention-history.ts` 解析 `past cursor` 错误文本。

## 修复方案与范围

- `historyCandidates`（或 `scanPlanFromSnapshot`）排除 `summary.blank === true` 的空白会话，且 `cursorFromError` / `readSessionEvents` 显式识别 `past cursor -1` 并返回合法空结果 `{ events: [], windowTruncated: false }` 而非失败 `undefined`。
- 零改 `vendor/dsh/`。

## 已修判定

- 同工作区存在 0 事件空白公司根会话时，打开 `AttentionTab` 与 HQ「概览 → 待你拍板」，不再出现「读取 ... 历史会话失败」红色报错，且 `failed === 0`；单测覆盖 `past cursor -1` 与 `blank: true` 场景红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/client/presence/attention-history.ts`
- 红：`cursorFromError` 拒绝负数游标且 `historyCandidates` 未排除 `blank: true`，导致 `past cursor -1` 触发 `failed += 1`，运行 `npx vitest run tests/client/presence/attention-history.spec.ts` 中 `BUG-458` 用例红
- 绿：解析 `-?\d+` 将 `cursor < 0` 视作合法空事件流并排除 `blank: true` 候选会话，同一命令 `npx vitest run tests/client/presence/attention-history.spec.ts` 全绿
- 提交：commit 8e2a094c
