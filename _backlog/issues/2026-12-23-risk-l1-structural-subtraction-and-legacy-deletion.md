---
status: 推敲中
opened: 2026-12-23
---

# 推敲：L1 结构减熵与旧双轨清零（P1 · 统一解析器 / 烧空白名单 / 删死兼容 / 拆深 Top 2 热区）

> 立卡：2026-12-23 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **来源研究**：[根治重复 Bug 漏网研究题](../research/stop-recurring-bugs-and-pstack-04/README.md) · [Owner 自我质询与最终裁决](../research/stop-recurring-bugs-and-pstack-04/2026-12-23-owner-self-interrogation-and-final-decisions.md)
> **兄弟卡**：[确定性防逃逸与破壁盲审（P0 · 已结）](../_archive/settled_issues/2026-12-23-risk-deterministic-bug-escape-and-fix-bite-prevention.md) · [L4 行为评测去污染与活基线（P2）](2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md)
> **计划去向**：`note` — 分切片交付后在 `notes/implemented/architecture/` 落 Note（计划 slug：`l1-structural-subtraction-and-legacy-deletion`）；**当前仅立卡定界，未开始实施**。

**问题与期望结果：** 即使拦住单上下文注入，`packages/company-pack/src/` 内高达 ~66–70k LOC 的存量复杂度熵仍在持续制造漏洞：手写解析器与重复 `DeliverablesCatalog` 导致双投影分裂、`44` 个文件硬编码 `.dsh-company`、`31` 个文件被 `hostDirectFsAllowlist` 永久豁免（`BUG-1063/1077` 温床）、`233` 处旧双轨兼容引诱短视 Agent 照抄错法、`cultivation.ts`（1,874L / 17 波）与 `company-hq.tsx`（2,883L / 10 波）反复长补丁。期望结果：按「先小爆炸半径、后拆深热区」的 4 个独立切片物理减熵，从类型与边界层让非法状态写不出来。
**当前情况：** 研究已定性并完成 4 切片依赖排序；依赖前置 [P0 卡](../_archive/settled_issues/2026-12-23-risk-deterministic-bug-escape-and-fix-bite-prevention.md) 已落地归档（破壁盲审与 PBT 护网就位）。
**未决问题：** Slice 3 动刀前需逐项实证 4 个旧兼容磁铁是否仍有真实外部在用盘数据（无则一波删除，有则隔离至单一边界适配器）。
**下一步：** P0 卡落定后，按 Slice 1 → Slice 2 → Slice 3 → Slice 4 逐切片提交、实跑破壁盲审并收口。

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
  - 不引入账号权限层或 Redis 锁（见 [账号层否决](../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md) · [Redis 否决](../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md)）；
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

## 关闭条件

Slice 1–4 各自完成独立提交与只读实跑破壁盲审（blocker = 0），三大白名单与 `debt-ceiling.spec.ts` 同步下调到位，上表命令实跑全绿并在 `notes/implemented/architecture/` 落成决定 Note 后，翻 `可关闭：是` 并归档。
