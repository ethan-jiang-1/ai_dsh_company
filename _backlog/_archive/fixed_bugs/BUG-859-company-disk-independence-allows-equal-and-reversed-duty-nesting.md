---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-859：`companyDiskIndependenceProblem` 放行 `dutyWorkspace === ownerWorkspace` 与反向嵌套 `owner` 在 `duty` 内

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
多节点模式要求私有 `ownerWorkspace` 与远端值班 agent 可读的 `dutyWorkspace` 物理隔离。但 `companyDiskIndependenceProblem` 复用了 owner 自身盘检查的豁免（`boot !== disk`）且只查 `isInside(boot, disk)`：
1. 当 `dutyWorkspace === ownerWorkspace`（含软链指向同一物理目录）时，`duty-host.ts` 与 `teamDiskProblems` 均放行；
2. 当 `ownerWorkspace` 嵌套在 `dutyWorkspace` 内（`owner = <duty>/owner`）时，`duty-host.ts` 放行并启动远端值班 agent，使其 `read`/`glob`/`grep` 可直接读取 owner 的私人培养记录、日志、收件箱与未共享草稿；
3. `teamDiskProblems` 也未检查不同角色节点间的两两盘路径重叠。

## 运行面
`host`（`packages/company-pack/src/host/workspace/company-disk-independence.ts`、`packages/company-pack/src/host/company-node/{duty-host,team-disks}.ts`）。

## 复现
准备含合法 v3 `.dsh-company/bundle.json` 的目录后直测：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { companyDiskIndependenceProblem } from './packages/company-pack/src/host/workspace/company-disk-independence.ts'
import { teamDiskProblems } from './packages/company-pack/src/host/company-node/team-disks.ts'
console.log({
  equal: companyDiskIndependenceProblem({ disk: validDisk, bootWorkspace: validDisk }),
  ownerInsideDuty: companyDiskIndependenceProblem({ disk: dutyDir, bootWorkspace: ownerInsideDutyDir }),
  teamEqual: teamDiskProblems([{ role: 'cfo', workspace: validDisk, dutyWorkspace: validDisk }]),
})
EOF
```
实跑结果：`companyDiskIndependenceProblem` 相等盘 → `undefined`；owner 在 duty 内 → `undefined`；`teamDiskProblems` 相等盘 → `[]`。

## 根因与证据
- `packages/company-pack/src/host/workspace/company-disk-independence.ts:57-67`：`if (boot !== disk && isInside(boot, disk))` 既豁免相等，又未检查反向 `isInside(disk, boot)`。
- `packages/company-pack/src/host/company-node/duty-host.ts:73-83` 与 `packages/company-pack/src/host/company-node/team-disks.ts:23-32`：直接复用同一函数检查 `dutyWorkspace` 与 `ownerWorkspace` 独立性，且 `teamDiskProblems` 未做跨节点两两重叠检测。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（文件系统 / 多盘物理隔离）。
- 同类排查：与 `BUG-833` 的 macOS 大小写问题叠加会进一步弱化 `isInside` 判据。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：为“独立盘不得与基准盘相等或双向嵌套”增加显式参数/独立校验模式（`duty` vs `owner` 禁相等、禁 `isInside(boot, disk)`、禁 `isInside(disk, boot)`），并在 `teamDiskProblems` 增加跨角色两两盘不重叠校验。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破 S1/S2 私有盘与共享值班盘的物理隔离）。

## 已修判定
- `dutyWorkspace === ownerWorkspace`、`ownerWorkspace` 在 `dutyWorkspace` 内以及任意两角色盘路径重叠时，`duty-host.ts` / `teamDiskProblems` 均拒绝并报明问题码；
- 合法独立双盘及 owner 自身校验场景不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/workspace/company-disk-independence.ts`、`packages/company-pack/src/host/company-node/team-disks.ts`、`packages/company-pack/src/host/company-node/duty-host.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/workspace/company-disk-independence.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/workspace/company-disk-independence.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
