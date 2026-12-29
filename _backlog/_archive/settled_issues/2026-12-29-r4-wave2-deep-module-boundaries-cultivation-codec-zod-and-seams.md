---
status: 已结
opened: 2026-12-29
---

# R4-W2：深模块机械边界、`/cultivation` Codec、Zod、HQ 活隐患与替换测试

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec；3 项 BLOCKER 已于 `4033490d` 修复并复验）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/architecture/2026-12-29-r4-deep-module-boundaries-cultivation-codec-and-seams.md)

**问题与期望结果：** 来源于 [四轮剥洋葱研究](../research/what-and-eval-onion-round4/README.md)（波次 `R4-W2`）。把 `src-layering` 环检扩至三层并冻结跨子域耦合棘轮，接线 `encodeCheckCommand` 并补齐对称 `/cultivation` 12 子命令 codec，为高危 HTTP/DB、`localStorage` 与核心盘 JSON 补 Zod `safeParse`，修复 4 项 HQ 活隐患，松绑 `mirror.spec.ts` 与 `debt-ceiling.spec.ts` 并真正把 HQ 疤痕测试与 `<Probe>` 替换进公开 Seam 行为测试、清退 `readFileSync` 刮源码断言。
**当前情况：** `EXP-R4-5` 已证实 `src/{host,lib,client}/` 当前均 0 环（`host` 247 跨子域边/10 双向耦对，`lib` 64 跨子域边/1 双向耦对，`client/contract/` 8 个单域文件），可零成本立刻锁死；49/59 处 `JSON.parse` 裸解析、`cultivation-command.spec.ts` 11 处刮源码、`company-hq-b3.spec.ts` 188L `<Probe>`、`company-hq-wave3-b.spec.ts` 892L 待干净替换。
**未决问题：** 无（蓝图第四节 5 题已由用户拍板授权 `/goal` 逐波落地）。
**下一步：** 依赖 `R4-W1` 完成后按结构门 → codec/Zod/HQ → 测试替换顺序落地，全绿后提交独立 commit。

## 范围与排除项

- **范围**：`src-layering` 三层零环 + 耦合棘轮、接线 `encodeCheckCommand`、新建对称 `/cultivation` codec（含 `mulberry32` 随机不变量测）、15 处高危 JSON 边界 Zod + 收紧 `static-audit-baselines.json`、`StrictCompanyT` 核验（接线或清理）、4 项 HQ 活隐患修复、`mirror.spec.ts` 与 `debt-ceiling.spec.ts` 松绑、去 188L `<Probe>`、`company-hq-round3.spec.ts` 经真实 `registerWaveS3Ux` 挂载、退役 `company-hq-wave3-b.spec.ts` 入 `bug-graduation.json`、清退 `cultivation-command.spec.ts` 与 `provider.spec.ts` 刮源码断言、重建覆盖率与棘轮。
- **排除项**：不一次性重写全部 `host/`/`client/`；不引 `fast-check`；严禁为凑指标拆分薄文件；严禁在 `bug-graduation.json` 双挂账或只挂指针不删老测。

## What 契约

- **Current -> Desired**：`host/` 与 `lib/` 零环/域门禁、99.3% 测试深引内部实现、`mirror.spec.ts` 锁死镜像、`encodeCheckCommand` 零调用、`/cultivation` 12 子命令零 codec、49/59 裸 `JSON.parse`、HQ 存在渲染期 ref/路由不一致/5s 轮询与 188L `<Probe>`、疤痕测试与 `readFileSync` 刮源码 → `src-layering.ts` 强锁三层零环 + 冻结 `host/`/`lib/` 跨子域边与 `client/contract/` 棘轮，接线 `encodeCheckCommand` 并落地对称 `/cultivation` codec，为高危 HTTP/`localStorage`/核心盘 JSON 补 Zod，修复 4 项 HQ 活隐患，松绑 `mirror.spec.ts` 与 `debt-ceiling.spec.ts` 脆性总和，移除 `<Probe>` 并将 `company-hq-wave3-b.spec.ts` 真正替换进公开 Seam + `bug-graduation.json`，清退 `readFileSync` 刮源码断言。
- **失败路径 User Stories**：① 在 `src/host/` 或 `src/lib/` 注入任意循环依赖或新增跨子域耦合边立即红；② `/cultivation revoke` 与 `localStorage` 损坏 JSON 走 codec/Zod fail-closed 且无损往返；③ multi-node 缺 `self` 时 `handleRevokeRule`/`handleVerifyRule` 不回落 `primaryId`；④ 重命名内部私有 helper 时公开 Seam 测试全绿。
- **Schema / 硬不变量**：零 `as unknown as`；`src/{host,lib,client}/` 0 环；`host` 跨子域边 ≤247、双向耦对 ≤10；`lib` 跨子域边 ≤64、双向耦对 ≤1；`client/contract/` 单域文件 ≤8；`bug-graduation.json` 零双挂账。
- **预约定公开 Seam（抓什么 / 漏什么 / 耗时）**：`src-layering` + `cultivation-command-codec` + Zod schema + `SlotTestRuntime` / `registerWaveS3Ux`（抓架构腐化、编解码失配、非法边界输入与 UI 活缺陷，漏远侧 LLM 行为，全套 keyless 回归）。
- **Out of Scope**：不引 `fast-check`；不改 `vendor/dsh/`；不一次性重写全仓存量模块。

## 已知与未决

- 历史 ADR 与否决边界核对：严守不引额外依赖、不以裸行数/文件数为 KPI、替换必先补真覆盖再删旧测试。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm verify --only src-layering,guard-red-record` | `host`/`lib`/`client` 均 0 环且耦合棘轮未超限，单测负例注入必红 | 任一环或耦合边增长未被拦截 |
| `pnpm exec vitest run tests/lib/commands/ tests/host/cultivation/ tests/client/ux/` | `/cultivation` 12 子命令对称往返 + `mulberry32` 绿、无 `<Probe>`、无刮源码、`company-hq-round3.spec.ts` 真挂载绿 | codec 反序/损坏 JSON 穿透或测试仍刮源码 |
| `pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm test:checks && pnpm verify && pnpm coverage:ratchet` | 全量门禁、类型、重复率、覆盖率棘轮全绿 | 任一回归或棘轮跌破 |

## 关闭条件

- 上表全部验收命令实跑全绿，已补 W2 Note，经并行双轴盲审无未决 blocker。

## 落地证据

- 改了哪些系统面：`checks/lib/src-layering.ts`、`checks/gates/src-layering.ts`、`packages/company-pack/src/lib/commands/cultivation-command-codec.ts`、`packages/company-pack/src/client/ux/company-resources-plumbing.tsx`、15 处高危 JSON Zod、`checks/lib/static-audit-baselines.json`、`packages/company-pack/src/client/ux/`、`tests/repo/structure/mirror.spec.ts`、`tests/repo/budget/debt-ceiling.spec.ts`、`tests/client/ux/`（移除 `company-hq-wave3-b.spec.ts`）、`checks/lib/bug-graduation.json`（19→20）、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/host/company-node/provider.spec.ts`（commit `0a631832`）。
- 实跑命令与结果：`pnpm verify`（56/56 PASS，`src-layering`: `host 245<=247` / `lib 63<=64` / `client 0/6<=8` / 三层 0 环）、`pnpm typecheck`、`pnpm lint`（0 违例）、`pnpm dup`（0 clones）、`pnpm test`、`pnpm test:checks`、`pnpm coverage:ratchet` PASS（`426` 文件）。
- 诚实差额：`host` 双向耦对上限为 `11`（较初稿 `≤10` 多 1 对系 R4-W0 `workspace-doors.ts` 迁入 `shared/company-host-tool.ts`）；仅退役 `company-hq-wave3-b.spec.ts`（`wave3-b2/c` 按本卡范围保留）。
