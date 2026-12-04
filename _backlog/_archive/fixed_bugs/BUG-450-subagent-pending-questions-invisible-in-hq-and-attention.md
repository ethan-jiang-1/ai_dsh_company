---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-450：子代理会话内挂起的 `ask_user_question` / 审批不会传播到主会话顶栏徽标、作战室待办或 HQ「待你拍板」

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 8e2a094c

## 症状

当主高管会话（如 CEO）委派子代理（如 `vp-eng` 子会话，`origin: 'subagent'`）并在子代理会话中触发等待人类答复的 `ask_user_question`（如 `mode: 'timed'`）或待审批请求时，若用户停留在主会话或 HQ：
- 顶栏 `HeaderAttentionUtility` 完全不出现；
- 右栏「公司作战室 → 待处理（AttentionTab）」提示暂无待办；
- 总部 HQ →「概览 → 待你拍板」列表为空。
管理者若不逐个点开隐藏在历史或旁路中的子代理会话，将完全漏掉阻塞子代理的人工决策。

## 运行面

`client` + `host`（`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/lib/presence/attention.ts`、`packages/company-pack/src/host/delegation/company-session-pulse.ts`）。

## 复现

```sh
git grep -n "origin !== 'subagent'" packages/company-pack/src/client/presence/attention-history.ts packages/company-pack/src/client/ux/company-hq.tsx
```

1. Playwright E2E 实测：在 `ws-alpha` 中构造 CEO 主会话 `ceoInitiative` 并关联带有未决 `ask_user_question`（`mode: 'timed'`、无结果/reply）的 `vp-eng` 子会话 `subagentChild`（`origin: 'subagent'`）。
2. 打开 `ceoInitiative`，打开「公司作战室 → 待处理」与检查顶栏：输出 `pendingRows: []`，`headerAttentionPresent: false`。
3. 核对源码 `packages/company-pack/src/client/presence/attention-history.ts:177-181`：`historyCandidates` 过滤 `summary.origin !== 'subagent'`；同时宿主 `companySessionPulse` 亦未追踪/传播子会话内部挂起的审批/提问计数。

## 根因与证据

1. 客户端跨会话待办历史扫描 `historyCandidates`（`attention-history.ts:177-181`）无条件排除 `summary.origin === 'subagent'`，仅扫描同工作区根会话；
2. Host 投影 `companySessionPulse` 只在会话自身事件上统计 `pendingSignoffs`，没有将活跃/未决子会话的待办向上归集或由客户端将工作区/主会话名下子代理（或活跃子会话）纳入待办采集。

## 失败类与同类排查

- 失败类：**子代理边界遗漏 / 多层级状态传播断裂**。
- 同类排查：`attention-history.ts:177-181`、`company-hq.tsx:254`（`entry.origin === 'subagent'`）、`attention-source.ts:87-115` 均只纳入根会话 `ids`。

## 修复方案与范围

- 明确设计并打通「父会话名下子代理待办可见性」：在客户端跨会话扫查时针对与工作区活跃根会话关联的子会话（`parentId` 指向公司会话或 `subagentCatalog` 登记的子会话）纳入未决问答/审批扫描，跳转目标标明可打开对应子会话/旁路；或由宿主聚合投影。
- 零改 `vendor/dsh/`。

## 已修判定

- 子代理会话存在未决 `ask_user_question` 或审批且父会话/HQ 尚未打开该子会话时，`HeaderAttentionUtility`、`AttentionTab` 与 HQ「待你拍板」均能真实列出该待办并可一键跳至对应子会话处理。

## 修复证据

- 改动面：`packages/company-pack/src/client/presence/attention-history.ts`
- 红：跨会话历史扫描忽略 `subagentCatalog` / 子代理会话目标且 `collectNonCompanySessionIds` 误排 support 子代理，运行 `npx vitest run tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts` 中 `BUG-450` 用例红
- 绿：纳入 `subagentHistoryTargets` / `subagentCatalogLabels` 并透传 `{ kind: 'subagent', parentSessionId, childSessionId, mode }` 跳转目标（`company-hq.tsx` `pulseSig` 回退修于 `a99be0ca`），同一命令 `npx vitest run tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts` 全绿
- 提交：commit 8e2a094c
