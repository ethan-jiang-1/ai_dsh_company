---
status: 已结
opened: 2026-12-23
---

# 推敲：L1 结构减熵与旧双轨清零（P1 · 统一解析器 / 烧空白名单 / 删死兼容 / 拆深 Top 2 热区）

> 立卡：2026-12-23 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 / interrogate）— 实跑破壁核验 3a521827..HEAD，经三轮修复复核至 BLOCKER = 0
>
> **结论/去向**：note — [L1 结构减熵以统一原语、白名单烧空、死兼容剥离与互斥状态机收口](../../../notes/implemented/architecture/2026-12-23-l1-structural-subtraction-and-legacy-deletion.md)
> **来源研究**：[根治重复 Bug 漏网研究题](../../research/stop-recurring-bugs-and-pstack-04/README.md) · [Owner 自我质询与最终裁决](../../research/stop-recurring-bugs-and-pstack-04/2026-12-23-owner-self-interrogation-and-final-decisions.md)
> **兄弟卡**：[确定性防逃逸与破壁盲审（P0 · 已结）](./2026-12-23-risk-deterministic-bug-escape-and-fix-bite-prevention.md) · [L4 行为评测去污染与活基线（P2）](../../issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md)

**问题与期望结果：** 即使拦住单上下文注入，`packages/company-pack/src/` 内高达 ~66–70k LOC 的存量复杂度熵仍在持续制造漏洞：手写解析器与重复 `DeliverablesCatalog` 导致双投影分裂、`44` 个文件硬编码 `.dsh-company`、`31` 个文件被 `hostDirectFsAllowlist` 永久豁免（`BUG-1063/1077` 温床）、`233` 处旧双轨兼容引诱短视 Agent 照抄错法、`cultivation.ts`（1,874L / 17 波）与 `company-hq.tsx`（2,883L / 10 波）反复长补丁。期望结果：按「先小爆炸半径、后拆深热区」的 4 个独立切片物理减熵，从类型与边界层让非法状态写不出来。
**当前情况：** Slice 1–4 与三轮 `interrogate` 盲审修复已全部提交（`dff9c88e`、`edb075e9`、`aac9d182`、`69a40fd7`、`5fc593e3`、`cc0b62cf`、`f4c037b4`），终局独立只读复核 `BLOCKER = 0`，已落成决定 Note 并归档。
**未决问题：** 无阻塞；已知残余（`company-hq.tsx` 四空间内联主体与 `cultivation.ts` 其余编排逻辑留作增量拆深、`hostRawFsMutatorAllowlist` 后续继续收窄、`company-support-isolation` 既有 replay 差异）已如实记入决定 Note。
**下一步：** 已关闭；继续推进兄弟卡 [L4 行为评测去污染与活基线（P2）](../../issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md)。

## 范围与排除项

- **范围内（4 个可独立提交、独立盲审的切片）**：
  1. **Slice 1 · 消除手写解析器、重复契约、裸 `.dsh-company` 与原型链字典**：
     - 将 `packages/company-pack/src/lib/docs/prd-check.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`、`packages/company-pack/src/host/run-bundle/bootstrap.ts`、`packages/company-pack/src/client/contract/company-identity.ts`、`packages/company-pack/src/lib/docs/yaml-scalar.ts` 内手写 YAML/frontmatter/Markdown 解析收口至单一权威原语（已安装 `yaml` 与 `packages/company-pack/src/lib/docs/markdown-shape-core.ts`），并把禁手写 frontmatter 正则检查扩至 `packages/company-pack/src/`；
     - 删除 `packages/company-pack/src/client/contract/deliverables-index.ts` 中重复的 `DeliverablesCatalog` 类型与解析器，统一消费 `packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`；
     - 将 `44` 个非 SSOT 文件中的 `121` 行裸 `.dsh-company` 字面量收敛至 `packages/company-pack/src/lib/shared/run-bundle-paths.ts` 与 `packages/company-pack/src/host/run-bundle/paths.ts`；
     - 将外部字符串键查找字典（如 `DRAFT_OWNER_BY_FILE`、`ROLE_ALIASES`、`presented` 映射等）迁为 `ReadonlyMap` 或 null-prototype 辅助，从 L1 根除原型链漏洞（替代易漏报的通用 AST 启发式）。
  2. **Slice 2 · 烧空三大永久白名单**：
     - 将 `hostDirectFsAllowlist` 从 `31` 个文件压降至仅剩 `≤3` 个内核 I/O 模块（`packages/company-pack/src/host/fs/safe-file.ts` 与 `packages/company-pack/src/host/run-bundle/company-root.ts` 等），使业务读写、写闸与拒软链全面收归既有 `R5:host-direct-fs` 强守；
     - 将 `frozenHeaderReadAllowlist`（`13` 处 / `11` 文件）与 `clientRawSlotRegisterAllowlist`（`34` 处 / `8` 文件）烧至 `0`；
     - 同步下调 `checks/lib/static-audit-baselines.json` 与 `tests/repo/budget/debt-ceiling.spec.ts` 常量。
  3. **Slice 3 · 清理 pre-1.0 死双轨旧兼容（`migrate-callers-then-delete-legacy-apis`）**：
     - 逐项核实 4 个高频旧兼容磁铁：`packages/company-pack/src/host/ledger/presented-ledger.ts`（0.3.10 `legacySlugs`）、`packages/company-pack/src/host/cultivation/cultivation-storage.ts`（`.legacy/` 迁移）、`packages/company-pack/src/lib/docs/prd-check.ts`（旧 `json-ledger`）、`packages/company-pack/src/client/contract/workspace-text.ts`（旧 `parentSessionId`）；
     - 无真实外部迁移契约者一波迁清所有调用方并删旧分支与旧测试；确有在用迁移需求者隔离到单一显式边界适配器并从主逻辑彻底剥离。
  4. **Slice 4 · 按状态机与深模块边界拆深 Top 2 多波热区**：
     - `packages/company-pack/src/host/cultivation/cultivation.ts`（1,874L / 17 波）：拆为纯命令解析校验（与 `packages/company-pack/src/client/contract/cultivation-actions.ts` 共享/往返对拍）、事务性安全存储（零裸 `node:fs`）与 Hub 协作派发；
     - `packages/company-pack/src/client/ux/company-hq.tsx`（2,883L / 10 波）：按 4 个正交空间拆出深模块，将 `32` 个散落 `useState` 及 `packages/company-pack/src/client/cultivation/CultivationCompose.tsx` / `packages/company-pack/src/client/ux/board-decision-card.tsx` 的布尔态集群重切为互斥联合类型（Discriminated Union）状态机，从类型层消灭 ABA、跨盘残留与重复提交非法态。
- **排除项**：
  - 严禁大爆炸单提交重写——每个切片独立提交、独立跑实跑破壁盲审与真入口烟测；
  - 不改变对外产品契约与用户可见行为（Slice 3 若发现某旧兼容有外部契约需求须先核实边界再动刀）；
  - 不引入账号权限层或 Redis 锁（见 [账号层否决](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md) · [Redis 否决](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md)）；
  - `vendor/dsh/` 绝对零字节改动。

## 已知与未决

- **历史 ADR 与否决边界核对**：已核对 `docs/contracts/host-and-lib.md`、`docs/contracts/client-ui.md`、`docs/contracts/data-model.md` 与 `notes/rejected/` 全部 6 份决定；注意 `client-ui` 仍须遵守 `company-ui-change-definition` 垂直小切片与双语成对约束。
- **未决事实（Slice 3 开工时实核）**：确认 4 处旧兼容是否存在活跃用户盘/快照回放依赖（尤其检查 `snapshots/replay/` 与发布历史）。

## 方案与取舍

- **为什么用 `ReadonlyMap` 与烧空既有白名单，而不是给静态审计再叠新规则？** 编译期类型和数据结构消除缺陷是 L1，比 L2 文本启发式更难绕过且零误报、净减维护量。
- **为什么 Slice 1→4 严格排顺序？** 先统一原语并收紧白名单，再删死分支，最后拆深两个超级大文件——避免在双套解析器与 31 个裸 FS 文件仍在时直接拆分，导致旧债搬家不消灭。

## 事实与读者

- 事实（新增/修改）：单一解析器原语、唯一 `DeliverablesCatalog` 契约、三大白名单烧空值、死兼容清理边界、Top 2 热区状态机模块边界。
- 唯一入口：`packages/company-pack/src/lib/docs/markdown-shape-core.ts`、`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`packages/company-pack/src/lib/shared/run-bundle-paths.ts`、`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/client/contract/company-slot-register.ts`。
- 读载体 / 写载体：host 运行时、client UI 面板与 `checks/lib/company-static-audit.ts`、`checks/gates/src-layering.ts`。
- 环境坏法：软链穿透、跨盘串扰、旧盘格式迁移、Client HMR 重载残留、原型链键碰撞（`constructor` / `__proto__`）。

## 验收标准

| 面 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| 单一原语与原型链消除 | `pnpm typecheck && pnpm lint && pnpm dup && pnpm test tests/lib/ tests/host/ tests/client/` | `DeliverablesCatalog` 唯一导出零重复定义；`packages/company-pack/src/` 零手写 frontmatter 正则与零非 SSOT 裸 `.dsh-company` 字面量；目标查找字典均过 `"__proto__"` / `"constructor"` 负例 | 任一重复解析器、`constructor` 命中原型链或裸 `.dsh-company` 漏网 → 红 |
| 三大永久白名单烧空 | `pnpm test tests/repo/budget/debt-ceiling.spec.ts && pnpm exec tsx checks/audit/company-static-audit.ts --strict --strict-surplus` | `hostDirectFsAllowlist ≤ 3`；`frozenHeaderReadAllowlist = 0`；`clientRawSlotRegisterAllowlist = 0`；`baselineSurplus = 0` | 白名单未下调或仍留多余条目 → 红 |
| 死兼容清理与构建 | `node ./node_modules/typescript/bin/tsc -b packages/company-pack && (cd packages/company-pack && ../../node_modules/.bin/tsdown) && pnpm verify` | 已删旧兼容零残余引用（`git grep` 清零）；host/client 双产物构建成功；58/58 门全绿且 `src-layering` 零跨域边/零环 | 残留旧 API 调用、构建失败或反向依赖 → 红 |
| 真实入口与 UI 回归 | `source tools/dev/env.sh && pnpm smoke:surface && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --expected` | 全部受影响面真实挂载通过；`ui-scene` 双页签金样一致、零 `pageerror` 与 SSE 告警 | 挂载失败、金样漂移、切盘/ABA 态回归 → 红 |

## 落地证据

- **提交链**：`dff9c88e`（Slice 1）· `edb075e9`（Slice 2）· `aac9d182`（Slice 3）· `69a40fd7`（Slice 4）· `5fc593e3`（首轮盲审修复）· `cc0b62cf`（二轮盲审 5 blocker 修复）· `f4c037b4`（终局 2 blocker + 4 non-blocker 修复，复核 `BLOCKER = 0`）。
- **核心改动面**：`markdown-shape-core.ts` / `charter-docs.ts` / `bootstrap.ts` / `company-identity.ts` / `prd-check.ts` / `requirements-check.ts` / `compliance-guards.ts` / `path-sanitize.ts` / `run-bundle-paths.ts` / `deliverables-index.ts`、`session-header.ts` / `company-slot-register.ts` / `safe-file.ts` / `governance-export.ts` / `src/index.ts`、`company-root-carriers.ts` / `carrier-registry.ts` / `company-static-audit.ts` / `static-audit-baselines.json` / `debt-ceiling.spec.ts`、`presented-ledger-legacy.ts` / `prd-legacy-json-adapter.ts` / `session-lineage.ts`、`cultivation-command-parse.ts` / `cultivation-hub-dispatch.ts` / `hq-state.ts` / `hq-workshop.tsx` / `company-hq.tsx` / `CultivationCompose.tsx` / `board-decision-card.tsx`、`cordis.patch.yml`、`src/host/README.md`、`docs/contracts/host-and-lib.md`、`docs/contracts/cultivation.md`。
- **实跑验证**：`tsc -b` + `tsdown` + `build-client.ts`（指纹 `44adb7dfca75`）、`company-static-audit --strict --strict-surplus`（`violations=0`、`baselineSurplus=0`、`hostDirectFsAllowlist=3`、`hostRawFsMutatorAllowlist=11`、`frozenHeaderReadAllowlist=0`、`clientRawSlotRegisterAllowlist=0`、`asNever=0`、`failOpenUndefined=52`、`unfilteredFallbackCatch=105`）、`pnpm typecheck`、`pnpm lint`、`pnpm dup`（`0 clones`）、`pnpm test:checks`（29/29, 307/307）、`pnpm test`（449/449, 4809/4809）、`pnpm verify`（58/58；`dist-freshness` skip、`backlog-gc-due` warn）、`pnpm notes:audit --strict`、`client-load.entry.ts` 与 `ui-scene.entry.ts --isolated --expected` 全绿（`cc0b62cf` 后无 UI 渲染路径改动，终局 `f4c037b4` 经只读实跑核验 `BLOCKER = 0`）。

## 关闭条件

Slice 1–4 各自完成独立提交与只读实跑破壁盲审（blocker = 0），三大白名单与 `debt-ceiling.spec.ts` 同步下调到位，上表命令实跑全绿并在 `notes/implemented/architecture/` 落成决定 Note 后，翻 `可关闭：是` 并归档。
