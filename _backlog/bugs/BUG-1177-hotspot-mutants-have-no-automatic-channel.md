---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1177：9 个 hotspot 历史回归变异体零自动通道——`MUTATION_FULL` 从未被任何脚本 / CI / hook 设置

> 严重级别：P1（守卫资产存在但永不执行）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`HOTSPOT_MUTANTS` 编码 BUG-688 / BUG-700 / BUG-702 与 RES-REM 守卫（tool-diet deny 撤除、retry 非幂等守卫撤除等 9 个变异体），`generative.e2e.ts` 虽登记为 weekly lane，但热点变异块被 `process.env.MUTATION_FULL === '1'` 门住，而该环境变量全仓只在 lane 自己的注释与代码里出现——`package.json`、`.github/`、`.githooks/`、`tools/lib/core/asset-lanes.ts`、`checks/lanes/keyless-lane.ts` 零引用。未设时整块跳过，lane 仍 exit 0。

## 运行面
checks/lanes（generative.e2e）＋ checks/lib（hotspot-mutants）＋ CI

## 复现
```sh
grep -rn "MUTATION_FULL" package.json .github .githooks tools/lib/core/asset-lanes.ts checks/lanes/keyless-lane.ts 2>/dev/null | wc -l
sed -n '52,56p' checks/lanes/generative.e2e.ts
grep -n "define('generative'" tools/lib/core/asset-lanes.ts
# 实测输出：
# 0
# if (process.env.MUTATION_FULL === '1') {      ← 未设时整块跳过
# define('generative', 'classic', ['weekly'], …)  ← 登记为 weekly，但强档被环境变量门住
```

## 根因与证据
`checks/lanes/generative.e2e.ts:54`（`if (process.env.MUTATION_FULL === '1')`）；`tools/lib/core/asset-lanes.ts:236` 的 lane 登记不含该环境变量；`checks/lanes/keyless-lane.ts` 无 `MUTATION_FULL`。正面结论（已核）：lane 自身 fail-closed 正确——`generative.e2e.ts:88-92` 在「既无 APPLIED 也无 NOT-FOUND」时 exit 1，`applyHotspotMutantTransform` 锚点缺失时抛 `HOTSPOT-MUTANT-TARGET-NOT-FOUND`；9 个变异体的锚点与 targetSpecs 全部命中（实跑 `total=9 problems=0`）。缺的是「没人打开它」。

## 失败类与同类排查
opt-in 开关无默认通道（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1176（审计无执行通道）、BUG-1135（门禁接线）。同类排查：其它被环境变量门住的强档（`checks/lanes/*` 的 `--ci` / `MUTATION_FULL` / `R8_SKIP_PREFLIGHT` 一类旁路）。

## 修复方案与范围
weekly lane 默认开启热点变异（或在 `asset-lanes.ts` 登记 `MUTATION_FULL=1` 的 weekly 变体）；lane 报告里打印「热点变异块是否执行」。

## 已修判定
weekly / CI 至少有一条通道实际执行 9 个 hotspot 变异体，且报告能证明执行过（APPLIED 计数 > 0）。
