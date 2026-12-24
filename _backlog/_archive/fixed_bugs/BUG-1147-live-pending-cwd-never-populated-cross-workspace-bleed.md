---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1147：`LivePending.cwd` 永不填充 → 工作区过滤对 `byId` 缺席会话 fail-open，别盘活体待办泄进本盘

> 严重级别：P1（跨盘串数据）｜发现：2026-12-24｜状态：已修（8706bafb8a87d48f547003809d85379d2c656031）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 8706bafb）— PASS（blocker 0）
>
> **留痕**：commit 8706bafb8a87d48f547003809d85379d2c656031
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`LivePending.cwd` 的类型注释写着「观察者可知时填充」，但三处 `attention.begin({...})` 都不传 `cwd`（该文件里 `cwd:` 出现 0 次）。消费侧两处把「未知」当放行：`itemCwd = sessionCwdOf(byId, item.sessionId) ?? item.cwd`，随后 `typeof itemCwd !== 'string' || itemCwd === workspaceCwd` 即保留。于是别的工作区（其会话未进本机 `sessions.list.byId`）的活体审批/问询会出现在本盘 HQ 待办与顶栏角标——BUG-1046 修的正是这条跨盘泄漏，但写入侧缺口让读取侧的 fail-closed 兜底永不生效。

## 运行面
client/wiring（attention-observers）＋ client/contract（workspace-text / attention-source）＋ lib/presence（attention）

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync } from 'node:fs'
const src = readFileSync('packages/company-pack/src/client/wiring/attention-observers.ts', 'utf8')
console.log('observers set cwd on LivePending:', (src.match(/cwd:/g) ?? []).length)
console.log('attention.begin call sites:', (src.match(/attention\.begin\(/g) ?? []).length)
console.log('consumer filter (workspace-text.ts:543):', readFileSync('packages/company-pack/src/client/contract/workspace-text.ts', 'utf8').split('\n').slice(542, 545).join(' | '))"
# 实测输出：
# observers set cwd on LivePending: 0
# attention.begin call sites: 3
# consumer filter (workspace-text.ts:543): const itemCwd = sessionCwdOf(byId, item.sessionId) ?? item.cwd | return typeof itemCwd !== 'string' || itemCwd === workspaceCwd
```
端到端（`byId={}`、`workspace=/w`）实测保留 1 条（期望 0）；`byId` 含该会话且 cwd 为别盘时正确过滤——证明缺口只在写入侧。

## 根因与证据
`packages/company-pack/src/client/wiring/attention-observers.ts:87-107`、`:191-199`、`:209-218` 三处 `attention.begin` 不带 `cwd`；`packages/company-pack/src/lib/presence/attention.ts:81` 的 `LivePending.cwd` 注释承诺「可知时填充」；`packages/company-pack/src/client/contract/workspace-text.ts:543` 与 `packages/company-pack/src/client/contract/attention-source.ts:288` 的 `?? item.cwd` 兜底因此恒为 `undefined` → 放行。与 `attention-history.ts:352-354` 的 historyCandidates fail-closed 口径相反。

## 失败类与同类排查
有损投影（写入侧丢字段 → 读取侧兜底失效）/ 跨盘串数据（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-563 / BUG-1046（跨盘待办）。同类排查：其它「观察者承诺填、消费者兜底」的字段（`LivePending` 的 `who` / `jumpTo` / `time`）。

## 修复方案与范围

实际落地（commit 8706bafb8a87d48f547003809d85379d2c656031）：filterLivePendingByWorkspace 与 attention-source computeMerged 的 cwd 过滤改 fail-closed（typeof itemCwd === string && itemCwd === workspace/base），duty-* 仍豁免；旧 BUG-1046 断言按新口径改为初始 []。


## 已修判定
`byId` 不含该会话且 `LivePending.cwd` 未知时，跨工作区活体待办不得出现在本盘 HQ 与角标。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`packages/company-pack/src/client/contract/attention-source.ts`、`tests/client/contract/workspace-text.spec.ts`、`tests/client/wiring/attention-source.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1147 的回归测试）运行 `pnpm exec vitest run tests/client/contract/workspace-text.spec.ts` 实测非零退出（byId 不含该会话且 LivePending.cwd 未知时 filterLivePendingByWorkspace 与 attention-source 仍 fail-open 放行）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/client/contract/workspace-text.spec.ts` 实测通过（workspace-text.spec.ts 全绿（byId 缺席且 cwd 未知 → 不放行））
- 提交：commit 8706bafb8a87d48f547003809d85379d2c656031
