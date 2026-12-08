---
status: 已定性
opened: 2026-12-07
---

# 全仓 TypeScript 与工程纪律对齐 vendor/dsh 调研：在已有 TS 产品包基础上，本仓距上游全栈工程标准还有多大差距，如何按三阶段零回归重构收口？

> 问题：借鉴兄弟仓 `ai_dsh_bsimulation` 的跨仓语言宪法，一手实盘测绘 `ai_dsh_company`（钉住 `vendor/dsh` `dsh-v0.2.2-rc.5` @ `9c2670d3bc`）在编译、类型感知 Lint、重复度、Client CSS Modules 与域分层、测试跑器、维护脚本与 6 项程序/结构门禁上的真实缺口与仓内暗坑，定性对齐边界与低风险重构路线。
> 消费者：用户 2026-12-07 委托的跨仓借鉴深挖与重构立项（关联三张有序重构卡：[ts-align-01 已结](../../settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md)、[ts-align-02 已结](../../settled_issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)、[ts-align-03 已结](../../settled_issues/2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)）。
> 产出的卡：[1/3 · 工具链/Lint/门禁基座与测试统一（已结）](../../settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) · [2/3 · Client CSS Modules 与 151 跨域环清零（已结）](../../settled_issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md) · [3/3 · 248 维护脚本迁 TS/tsx 与临时例外核销（已结）](../../settled_issues/2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)
> 结论：本仓产品包主干虽已 ~99% TS/TSX 且 `lib/` 已撤出 Git，但实盘干跑证实存在 4 块真实缺口（Oxlint 缺类型感知/sonarjs/@stylistic 与根 tsconfig references 暗坑、Client 存在 3,374L 单体 `styles.ts` 与 151 条跨域边/10 对双向环、249 `.mjs` + 2 `.js` 维护脚本 0% TS 与 19 份 `tests/checks` 仍在 `node:test`、`vitest.config.ts` 仍用 `pool: 'threads'`）；确立以 `vendor/dsh` 为默认基准、严守 `MAX_GATES = 72`（新守卫全部并入既有 owner 门禁/审计）与 5 项永久闭集例外，拆 3 张有序重构卡（Tier A 合计约 12.5–19.5 人日）增量收口，Tier B 逐文件 100% 覆盖率（225/287 文件未满）延后至卡 1/2 消冗后单评。
> 归档：2026-12-08

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-07-company-language-and-engineering-audit.md](2026-12-07-company-language-and-engineering-audit.md) | `[实盘审计]` 全仓语言分布、完整版 Oxlint 与 `jscpd 60/6` 一手干跑账单、Client 151 跨域边与 `styles.ts` 3,374L 解剖、10 处本仓暗坑及 Tier B 账单 | 2026-12-07 |
| [2026-12-07-company-alignment-architecture-and-roadmap.md](2026-12-07-company-alignment-architecture-and-roadmap.md) | `[重构蓝图]` 5 个本地适配槽位、唯一闭集例外表、72 门封顶下的既有 owner 吸收映射、3 卡切分与风险控制及待拍板点 | 2026-12-07 |
