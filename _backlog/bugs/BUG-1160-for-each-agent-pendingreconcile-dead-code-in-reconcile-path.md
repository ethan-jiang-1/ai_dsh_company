---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1160：`for-each-agent` 的 `pendingReconcile` 兜底在 reconcile 路径被 `reconciling` 短路 → 重挂期间到达的 「tools/change」 静默丢弃

> 严重级别：P1（守卫注入停在旧 preset）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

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
守卫顺序错导致兜底失效 / 生命周期（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1095（本条是其修复不完整）。同类排查：其它「重入守卫 + 队列」组合（`tools/lib/core/asset-lanes.ts` 的 lane 选择、`tools/lib/core/dev-instance.ts` 的窗口重启）。

## 修复方案与范围
把 `reconciling` 期间到达的变更也写入 `pendingReconcile`（或用「当前目标 preset 版本号」比对，reconcile 结束时发现目标已变即再跑一轮）。

## 已修判定
reconcile 进行中到达的 「tools/change」 在本轮 reconcile 结束后自动再跑一轮，纤维最终停在最新 preset。
