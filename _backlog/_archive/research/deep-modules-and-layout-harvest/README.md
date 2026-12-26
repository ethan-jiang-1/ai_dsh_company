---
status: 已定性
opened: 2026-12-26
---

# 02-deep-modules-and-layout 消化：深模块透镜可借，目录入口门禁不照搬

> 问题：外部资料 `mattpocock-skills/_for_coding_agents/02-deep-modules-and-layout`（`INDEX` / `deepening` / `design-it-twice` / `directory-and-boundaries` / `hotspot-architecture-scan`）里，哪些内容本仓已有、哪些值得吸收、哪些不适合？深模块 / seam / deletion test / 路径深度入口门禁 / hotspot 巡检里，哪些有本仓局部证据，哪些只配停在纸上？
> 消费者：用户 2026-12-26 委托；[2026-12-27 删除五只旧页签 issue](../../settled_issues/2026-12-27-delete-legacy-five-tabs.md) 消费
> 产出的卡：[2026-12-27 删除五只旧页签（C2）](../../settled_issues/2026-12-27-delete-legacy-five-tabs.md)（仅 C2；其余候选留研究）
> 结论：**能汲取的是「深模块」判断透镜（leverage / locality / seam / deletion test）与一次热点限域的只读巡检，不是又一册目录入口门禁**：本仓 `src-layering` 已钉层方向 + client 7 域 0 跨域 / 0 环，包 `exports` 已封跨包深 import；实测 265 文件 / 1,335 相对 import / 0 环、同层跨组 282 条 / 121 文件、测试 955 条直引 241 源文件（90.9%）→「每域根入口 + 路径深度定公私 + dependency-cruiser」不照搬。2 个 fresh-context 子代理按该包协议扫出 6 个候选（3 Strong / 3 Worth exploring），唯一 Top = host 工具守卫装配 seam（7 处重写同一 Cordis 契约）；**未改生产代码，等用户选择**。2026-12-27 深查：**仅 C2 达「可 promote」高置信**（真实删除探针后 typecheck / lint / verify / 5,019 tests 全绿，再还原）；其余待设计。
> 归档：2026-12-27

## 判断摘要

1. **已有、无需重复造**：`src-layering` 的层方向 / client 域图 0 跨域 + 0 环门禁（`pnpm verify` 58/58 gate、`src-layering ×265 文件 / 1,335 条相对引用`）、`package.json exports` 的跨包深 import 封锁、src↔tests 镜像、`shared` 的 deletion test 准入、每目录 README + 根 `AGENTS.md` 指针。
2. **可借（判断层）**：8 词词表、leverage 不是行数比、**Deletion Test**、**two adapters = real seam**、interface is the test surface。本轮已真的用它们做了一次只读巡检（见[扫描页](./2026-12-26-hotspot-architecture-scan.md)）。
3. **不搬（本轮明确否决）**：按路径深度定公私的目录入口 + dependency-cruiser。代价实测：282 条 host/lib 同层跨组边 / 81 对 / 121 文件 + 955 条 test→src 直引 / 241 文件要重排；现有 `src-layering` 已用 0 依赖的 `importSpecifiers` 覆盖更高杠杆的 WHOM 方向。
4. **只读实验的负结论**：全 src 0 环、只有 1 个 `index.ts`（`client/index.ts`）、re-export-only 文件 0、`vi.mock` 只有 3 处。这些数字否掉了「本仓缺目录入口门禁」的前提，也说明不该往 58/58 封顶的 gate 清单里再塞 `no-circular`。
5. **下一步**：6 个热点候选见[扫描页](./2026-12-26-hotspot-architecture-scan.md)（唯一 Top：H1 host 工具守卫装配 seam；另 C2 五只旧页签只剩测试消费者、H2 旧 workspace 文件账本状态机是两个 Strong 的纯删除）。按该包协议**停在人类拍板处**；你选 1 个才进 fresh 会话实施。
6. **未做**：未改生产代码、合同、gate 或 docs；未把 02 包的想法写成新规则。
7. **2026-12-27 深查**（[promotion 审计](./2026-12-27-promotion-confidence-audit.md)）：C2 在真实树上做过删除探针（typecheck / lint / verify / 5,019 tests 全绿）后还原 → 唯一可 promote（高置信）；H1 / H2 / C1 / C3 / H3 事实重验成立但接口或 cut 未定，仍需设计 → 不 promote。已按用户 2026-12-27 指示把 C2 promote 为 [issue](../../settled_issues/2026-12-27-delete-legacy-five-tabs.md)（待落地，尚未授权实施）；同日用户点名授权后已实施并随卡归档（`4f3e07eb` / `604039e2`）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-26-digestion-matrix.md](./2026-12-26-digestion-matrix.md) | 五份材料逐条对照本仓现状：已有 / 可借 / 不搬 + 本轮处置（含明确不做的 6 条） | 2026-12-26 |
| [2026-12-26-repo-baseline-and-import-graph.md](./2026-12-26-repo-baseline-and-import-graph.md) | 本仓 import 图基线与 4 个只读实验：265 文件 / 1,335 边 / 0 环 / 282 跨组边 / 955 测试直引；目录入口门禁的适用性结论 | 2026-12-26 |
| [2026-12-26-hotspot-architecture-scan.md](./2026-12-26-hotspot-architecture-scan.md) | Hotspot Architecture Scan 只读巡检：6 个 6 字段候选、唯一 Top recommendation、已考察不合格项与限制 | 2026-12-26 |
| [experiments/import-graph-audit.ts](./experiments/import-graph-audit.ts) | 可复跑的只读证据脚本（复用 `checks/lib/src-layering.ts` 的解析器，不装新包、不写盘） | 2026-12-26 |
| [2026-12-27-promotion-confidence-audit.md](./2026-12-27-promotion-confidence-audit.md) | Promote 前深查：C2 真实删除探针全绿（唯一可 promote）；H1/H2/C1/C3/H3 的 blocker 与下一步 | 2026-12-27 |

复跑：`pnpm exec tsx _backlog/research/deep-modules-and-layout-harvest/experiments/import-graph-audit.ts`

## 证据边界

- 数字 = HEAD `ebd9318d` 的 2026-12-26 只读扫描；文件级相对 import，不含符号级 / 类型级解析，也不含 `.css` 的 82 条未解析 specifier。
- hotspot 候选来自 2 个 fresh-context 只读子代理 + churn 热点，不是全仓审计；Strength 是候选排序信号，不是验收结论。
- 本轮没有实现、没有改生产代码；也未把候选的「下一步」当授权。
