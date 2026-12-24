---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1137：契约数据面（UI 金样 / replay 夹具 / 评测语料）零写锁且刷新开关无封禁 → 回归网可被一条命令洗白

> 严重级别：P1（回归网盲区）｜发现：2026-12-24｜状态：已修（eaf34fd06902a352d4a3d3895dd05e55e2f465cd）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 eaf34fd0）— PASS（blocker 0；首轮 2 blocker 修复于 eaf34fd0 复核清零；主修复 b67fcfce）
>
> **留痕**：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
契约数据与 Runner 同域（RE-51 三域保护缺口）/ 快照被顺手刷新（[failure classes](../../../tests/failure-classes.md)）。同类：其它 docs-only 归类里承载判据的资产（`tests/fixtures/**`、`packages/company-pack/content/**`）。

## 修复方案与范围

实际落地（commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd）：snapshots/corpora、replay、visual 移出 docs-only 并在 planPrePush 定向消费 spec（corpora→behavior-eval-corpus/verifier-calibration，replay→replay-logic，visual→ui-expected）；新增 refreshFlagProblems 扫 package.json scripts、.githooks 与 .github/workflows 封禁 --refresh/--refresh-expected/INSTA_UPDATE/UPDATE_EXPECT（先剥离空引号）；盲审 B2 追加 checks/lib/replay-seal.ts 对 5 场景 replay/ 与 workspace.expected/ 共 28 文件建 sha256 封印 snapshots/replay/seal.json 并接入 verify 常驻门 replay-scene-liveness，篡改 tool-schemas 或模型回复正文即红。


## 已修判定
改动金标答案或回放夹具工具结果后，pre-push 至少有一条检查会红；CI 与 hook 环境无法执行刷新开关。

## 修复证据

- 改动面：`tools/lib/core/asset-lanes.ts`、`checks/lib/replay-seal.ts`、`checks/gates/replay-scene-liveness.ts`、`checks/lib/ui-expected.ts`、`checks/gates/ui-expected-freshness.ts`、`tests/repo/budget/asset-lanes-routing.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1137 的回归测试）运行 `pnpm exec vitest run tests/repo/budget/asset-lanes-routing.spec.ts` 实测非零退出（snapshots/** 落 docsOnly 仅 verify 无消费 spec，刷新开关零封禁，replay 夹具内容无任何判据）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/repo/budget/asset-lanes-routing.spec.ts` 实测通过（asset-lanes-routing.spec.ts 全绿（含 replay seal 篡改红案/未篡改绿案））
- 提交：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
