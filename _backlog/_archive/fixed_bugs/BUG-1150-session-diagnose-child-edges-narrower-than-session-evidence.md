---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1150：`summarizeSessionTree` 的子代来源比 `session-evidence.childLinks` 窄 → 未链接子会话被静默丢弃，判官对其写盘不可见

> 严重级别：P1（评测判官盲区，当前潜伏）｜发现：2026-12-24｜状态：已修（27ec5fa194e6ead97469011eb85ee6c909173033）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 27ec5fa1）— PASS（blocker 0）
>
> **留痕**：commit 27ec5fa194e6ead97469011eb85ee6c909173033
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
会话树只从 lead 沿 `childrenByParent` 前序遍历，边只有两个来源（父日志的 `subagent/catalog` / `team/member` 事件，或子日志头的 `parentSession`）。任一不匹配 → 该子会话不进 `nodes`、其 action 不进 `timeline`、不参与 `allFinalSucceeded`，且无任何诊断；驱动 `readTrialSessionTree` 明明把所有非 lead 目录都交上去了，丢在纯函数里。子会话写 CEO 的 `final.md`（越权代笔）因此对 Minefield 判官完全消失，实测 `pass: true`。而 `tools/lib/session/session-evidence.ts` 的 `childLinks` **多认一种** `tool-workflow/agent-start`（`data.info.childId`）——两份实现对「子代来源」的定义已经漂移。

## 运行面
tools/lib/session（session-diagnose → motion-trajectory-oracle → behavior-eval-cases）＋ tools/drivers（sdk-eval-driver）

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync } from 'node:fs'
const a = readFileSync('tools/lib/session/session-diagnose.ts', 'utf8')
const b = readFileSync('tools/lib/session/session-evidence.ts', 'utf8')
const types = (s: string) => [...new Set([...s.matchAll(/type === '([a-z/-]+)'/g)].map(m => m[1]))].sort()
console.log('session-diagnose edge event types:', types(a))
console.log('session-evidence edge event types:', types(b))
console.log('diagnose knows tool-workflow/agent-start:', a.includes('tool-workflow/agent-start'))"
# 实测输出：
# session-diagnose edge event types: [ 'agent-team/member', 'subagent/catalog', 'team/member' ]
# session-evidence edge event types: [ 'subagent/catalog', 'team/member', 'tool-workflow/agent-start' ]
# diagnose knows tool-workflow/agent-start: false
```
判官侧实测（子会话头无 `parentSession`、父日志无 catalog 事件）：`nodes: session-lead | timeline kinds: named-delegate | verdict: {"pass":true,"hits":[],"finalSuccess":true,"turns":1}`；补上 `parentSession` 后同一棵树 `hits: ["ghost-writing","ghost-writing"]`。

## 根因与证据
`tools/lib/session/session-diagnose.ts:817-849` 的 `childrenById` 只由 `subagent/catalog` 与 `team/member` / `agent-team/member` 填充；`:1092-1115` 只有两条建边规则；`:1120-1176` 的 `walk` 只走可达节点、无孤儿上报；`:1280-1293` 的 `nodeHasActivity` / `allFinalSucceeded` 只看 `nodes`。`tools/lib/session/session-evidence.ts:465-487` 的 `childLinks` 认三种（含 `tool-workflow/agent-start` 的 `data.info.childId`）。

## 失败类与同类排查
Oracle 假绿通道（vacuous pass）/ 双实现漂移（[failure classes](../../../tests/failure-classes.md)）。缓解事实：本机 1029 份真子会话日志头全部带 `parentSession`（`origin=subagent|parent=yes`），当前 vendor 形状下靠第二条建边规则兜住 → 现网未观测到触发；触发条件 = workflow 派生只发 `tool-workflow/agent-start`、或子会话头缺 `parentSession`（崩溃 / 异构来源）。

## 修复方案与范围

实际落地（commit 27ec5fa194e6ead97469011eb85ee6c909173033）：session-diagnose 引入 session-evidence.childLinks 收口子代来源（补 tool-workflow/agent-start 顶层 data.childId 与 agent-team/member；旧 data.info.childId 兼容），只补缺不覆盖更具体的 label；summarizeSessionTree 计算并返回 orphanSessions（有日志但不可达），motion-trajectory-oracle 对 orphanSessions 非空强制 pass=false 并在 summary 点名。


## 已修判定
存在未链接子会话时 `summarizeSessionTree` 必须上报孤儿并让轨迹判官不得返回 `pass: true`；两份实现的子代事件类型集合一致。

## 修复证据

- 改动面：`tools/lib/session/session-diagnose.ts`、`tools/lib/session/session-evidence.ts`、`tools/lib/session/motion-trajectory-oracle.ts`、`tests/session/session-diagnose.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1150 的回归测试）运行 `pnpm exec vitest run tests/session/session-diagnose.spec.ts` 实测非零退出（tool-workflow/agent-start 子代边漏认、无链接子会话静默丢弃、轨迹判官仍 pass）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/session/session-diagnose.spec.ts` 实测通过（session-diagnose.spec.ts 全绿（workflow 子代入树 + orphanSessions 上报 + oracle pass=false））
- 提交：commit 27ec5fa194e6ead97469011eb85ee6c909173033
