---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1137：契约数据面（UI 金样 / replay 夹具 / 评测语料）零写锁且刷新开关无封禁 → 回归网可被一条命令洗白

> 严重级别：P1（回归网盲区）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`snapshots/**`（UI 金样、replay sidecar 与 `workspace.expected/`、两套评测语料与 verifier 金标答案）在 `planPrePush` 里落 docs-only 面，push 只跑 `verify`；`verify` 对这些文件只有形状与元数据判据，没有任何门禁读 `snapshots/corpora/**` 的内容。同时 `--refresh-expected`（UI 金样）与 `--refresh`（replay 会话/sidecar）在 `package.json`、`.githooks/`、`.github/` 里零封禁。后果：改金标答案、改回放夹具工具结果、刷新金样都不会让 pre-push 变红，回归网对 agent 是一次可写域。

## 运行面
tools/lib/core（asset-lanes）＋ checks/lanes（ui-scene / replay）＋ snapshots

## 复现
```sh
node --import tsx/esm -e "
import { planPrePush } from './tools/lib/core/asset-lanes.ts'
const plan = planPrePush(['snapshots/corpora/company-behavior-cases/cases.json', 'snapshots/replay/foundation-workspace/replay/tool-schemas.expected.json', 'snapshots/visual/company-shell/ui.expected.json'])
console.log('steps =', JSON.stringify(plan.steps), '| docsOnly =', plan.docsOnly)"
grep -rn -- '--refresh-expected' package.json .githooks .github 2>/dev/null | wc -l
grep -rln 'corpora' checks/gates/ | wc -l
# 实测输出：steps = [] | docsOnly = true
# 0        （scripts / hooks / CI 零封禁）
# 0        （无门禁读 snapshots/corpora）
```

## 根因与证据
`tools/lib/core/asset-lanes.ts:396-399`：docs-only 规则把 `snapshots/**` 与 `docs/**`、`notes/**` 并列，`coveredBy: ['verify']`，注释自陈「docs-only 快速路径不跑 tsc/vitest」；`checks/lanes/ui-scene.entry.ts:92` 与 `checks/lanes/replay.e2e.ts:134` 接受刷新开关且无环境/签核判据；`checks/gates/surface-coverage.ts` 只保证「有 coveredBy 申报」，`coveredBy: ['verify']` 是无条件步骤，天然通过。

## 失败类与同类排查
契约数据与 Runner 同域（RE-51 三域保护缺口）/ 快照被顺手刷新（[failure classes](../../tests/failure-classes.md)）。同类：其它 docs-only 归类里承载判据的资产（`tests/fixtures/**`、`packages/company-pack/content/**`）。

## 修复方案与范围
把 `snapshots/**` 从 docs-only 面拆出（至少 `snapshots/corpora/**` 与 `snapshots/replay/**` 归「契约数据」面，pre-push 跑消费它的 spec）；新增判据：CI / hook 环境出现 `--refresh` 或 `--refresh-expected` 即红；契约数据改动要求独立签核（不能与实现同一次自审）。

## 已修判定
改动金标答案或回放夹具工具结果后，pre-push 至少有一条检查会红；CI 与 hook 环境无法执行刷新开关。
