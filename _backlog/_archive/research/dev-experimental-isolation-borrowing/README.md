---
status: 已定性
opened: 2026-12-11
---

# 开发态实验插件隔离加固与发布边界：兄弟仓方案借鉴审计

> 问题：对照兄弟仓 `ai_dsh_assitant` 已结案收口卡 `261211-dev-only-experimental-isolation-hardening.md`（及其研究底座 `261211-dev-only-experimental-plugins.md`），本仓 `ai_dsh_company` 是否存在同类开发态实验包串用、发行包实验依赖泄漏与排障文档漂移？哪些值得借鉴落地、哪些因契约与治理边界不同必须裁剪或拒绝？
> 消费者：[开发态实验插件隔离加固、实例账本防串用与发布边界收口](../../settled_issues/2026-12-11-dev-experimental-isolation-hardening.md)
> 产出的卡：[2026-12-11-dev-experimental-isolation-hardening.md](../../settled_issues/2026-12-11-dev-experimental-isolation-hardening.md)
> 结论：**值得有选择地借鉴，但绝不能照搬“零实验包”模板**。核查实锤命中三类真实缺口：① **`window.ts` + `dev-instance.ts` 存在双向静默串用缺陷（P1，比兄弟仓更宽）**——实例账本完全不记录启动参数/overlay/mode/workspace，导致普通 `pnpm window` 与 `--debug`（含 `captureFetch: true` 明文抓包）、`--no-diag`、`--patch`、`--link`、`--workspace` 双向互串；② **动态实验包事实源守卫缺失且已实锤漏出 1 个历史残留**——`vendor/dsh/packages/experimental/` 当前有 63 个实验包（其中 21 个无 `experimental` 前缀），本仓在 `packages/company-pack/package.json`（及根 `package.json`）仍残留 BUG-430 已摘除的 `@deepseek-ai/dsh-tool-session-query`；③ **4 处排障文档/契约漂移**（`run-ops.md` 仍写已禁用的 `/export` 且缺 `window --debug`/`client-ui-stats`、`debug.overlay.yml` 头注未提 `window --debug`、`web-window-ops` 漏 `--debug`、`release.md` 将 4 角色 browser 组写成“六角色”）。落地须守住本仓两条独有约束：保留 `docs/contracts/release.md` 签约的唯一条件实验 peer `@deepseek-ai/dsh-experimental-browser-use-playwright-mcp`（显式白名单 + `optional: true`），且**不新增第 73 个 gate**（`checks/gates/` 已顶 `72/72` 封顶，须合入既有 `pack-shape`/`preset-row-deps`/`src-layering`）。
> 归档：2026-12-11

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-11-borrowing-audit.md](2026-12-11-borrowing-audit.md) | 逐项对照审计：兄弟仓四块改动 vs 本仓代码/门禁/账本/文档实测底数、真缺口清单、不照搬边界与建议切片方案 | 2026-12-11 |
