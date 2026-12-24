---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1160：`for-each-agent` 的 `pendingReconcile` 兜底在 reconcile 路径被 `reconciling` 短路 → 重挂期间到达的 「tools/change」 静默丢弃

> 严重级别：P1（守卫注入停在旧 preset）｜发现：2026-12-24｜状态：已修（8706bafb8a87d48f547003809d85379d2c656031）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 8706bafb）— PASS（blocker 0）
>
> **留痕**：commit 8706bafb8a87d48f547003809d85379d2c656031
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
BUG-1095 为「重挂期间 preset 又变」加了 `pendingReconcile` 队列，但两个重入守卫的判断顺序写反：先 `if (disposed || reconciling.has(agent)) return`，再 `if (attaching.has(agent)) pendingReconcile.add`。于是 reconcile 进行中到达的 「tools/change」 既不入队也不重挂，纤维停在中间 preset 的守卫上，直到下一次 「tools/change」 才补上——agent 带旧 preset 的 workspace fence / compliance guards 继续跑。

## 运行面
host/run-bundle（for-each-agent）＋ 所有 `injectEachAgent` 消费者（workspace fence / compliance guards / tool-diet）

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync } from 'node:fs'
const lines = readFileSync('packages/company-pack/src/host/run-bundle/for-each-agent.ts', 'utf8').split('\n')
console.log(lines.slice(148, 170).join('\n'))"
# 实测输出（节选，守卫顺序）：
#   if (disposed || reconciling.has(agent)) return          ← 先短路
#   ...
#   if (attaching.has(agent)) { pendingReconcile.add(agent); return }   ← 只有 attaching 路径入队
#   reconciling.add(agent) ... finally { reconciling.delete(agent) }
```
端到端实跑（`runtime/tmp/r8-regress/probe-foreach.ts`）：`inject A → dispose B / inject B / callback B`（reconcile 进行中到达的 C 变更）后 `pendingReconcile` 未入队，纤维停在 B；再发一次 「tools/change」 才补上 C。

## 根因与证据
`packages/company-pack/src/host/run-bundle/for-each-agent.ts:150-154`（先 `reconciling` 短路，再 `attaching` 入队）、`:160-168`（`reconciling.add` → `detach` → `attach`，`finally` 才 delete）、`:129-131`（attach 尾部消费队列）。BUG-1095 的已修判定声称兜住了该竞态，实际兜底在 reconcile 路径是死代码。

## 失败类与同类排查
守卫顺序错导致兜底失效 / 生命周期（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1095（本条是其修复不完整）。同类排查：其它「重入守卫 + 队列」组合（`tools/lib/core/asset-lanes.ts` 的 lane 选择、`tools/lib/core/dev-instance.ts` 的窗口重启）。

## 修复方案与范围

实际落地（commit 8706bafb8a87d48f547003809d85379d2c656031）：reconcileAgent 先判 disposed，再让 reconciling/attaching 都走 pendingReconcile.add；try/finally 后若 pendingReconcile 有本 agent 再跑一轮（同 preset 自然早退，防死循环）。


## 已修判定
reconcile 进行中到达的 「tools/change」 在本轮 reconcile 结束后自动再跑一轮，纤维最终停在最新 preset。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/for-each-agent.ts`、`tests/host/run-bundle/for-each-agent.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1160 的回归测试）运行 `pnpm exec vitest run tests/host/run-bundle/for-each-agent.spec.ts` 实测非零退出（reconcile 进行中到达的 tools/change 因 reconciling 先短路不入 pendingReconcile → 纤维停在中间 preset）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/host/run-bundle/for-each-agent.spec.ts` 实测通过（for-each-agent.spec.ts 全绿（sync-inject 复现：calls ceo→cfo→vp-eng））
- 提交：commit 8706bafb8a87d48f547003809d85379d2c656031
