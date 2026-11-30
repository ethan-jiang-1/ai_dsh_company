# Agent Note: 退役仓根 `CLAUDE.md` 与 `.claude/` 兼容软链

Status: implemented

> （2026-11-29；部分取代 [2026-11-27-docs-16-file-standard-alignment.md](../process/2026-11-27-docs-16-file-standard-alignment.md) 中仓根双软链条款）

## 决定

1. **移除仓库根目录 `CLAUDE.md` 与 `.claude/` 目录（原仅含 `.claude/skills` 符号链接）**：延续 [2026-11-16-retire-claude-md-symlink.md](../../archived/simplification/2026-11-16-retire-claude-md-symlink.md) 清理原则，本仓研发完全不采用 Claude Code，`vendor/dsh/packages/skill/skill-filesystem/src/index.ts` 原生扫描 `.dsh/skills` 与 `.agents/skills`（不消费 `.claude/`），且根规范指令唯一真身为 [`AGENTS.md`](../../../AGENTS.md)。
2. **同步清理门禁、测试与触发面规则**：从 [`checks/gates/layout-block.mjs`](../../../checks/gates/layout-block.mjs) 移除 `REQUIRED_SYMLINKS` 强制及 `KNOWN_TOP` 的旧前缀，保留 `AGENTS.md` 布局路径与 `×0` 防空转校验；同步更新 [`AGENTS.md`](../../../AGENTS.md)、[`tests/checks/gates-negative.test.mjs`](../../../tests/checks/gates-negative.test.mjs) 与 [`tools/lib/core/asset-lanes.mjs`](../../../tools/lib/core/asset-lanes.mjs)。
3. **保留产品运行态用户项目兼容与 `vendor/dsh` 只读边界**：`packages/company-pack/presets/*/agent.cordis.yml` 的 `instructionFileCandidates: ['AGENTS.md', 'CLAUDE.md']` 面向终端用户任意工作区而非本仓开发，[`docs/contracts/repo-hygiene.md`](../../../docs/contracts/repo-hygiene.md) 的 `.claude/settings.local.json` 残渣拒收规则与 `vendor/dsh/` 上游只读内容均保持不变。

## 备选方案

- **仅在文档声明不使用 Claude Code 但保留软链与 `REQUIRED_SYMLINKS` 门禁**：维持零收益历史兼容壳并误导读者以为本仓支持 Claude Code 研发环境。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 仓根唯一入口指令与技能目录 | [`AGENTS.md`](../../../AGENTS.md) · [`.agents/skills/`](../../../.agents/skills) | 仓根无 `CLAUDE.md` 与 `.claude/` |
| 入口布局存在性门禁 | [`checks/gates/layout-block.mjs`](../../../checks/gates/layout-block.mjs) | 仅检 `AGENTS.md` `## 布局` 路径与 `×0` 防空转 |

## 验证

| 检查 | 失败类 / 层 | 实跑结果 |
|---|---|---|
| `pnpm test:checks` | 文档指针 / 门禁负控 | `gates-negative.test.mjs` 与全部 12 支门禁自测 `PASS`（验证 `layout-block` 表布局绿、死路径红、无布局节 ×0 红） |
| `pnpm verify` + `pnpm notes:audit --strict` | 文档指针 / 结构门禁 | `layout-block`、`bare-path`、`retired-path`、`surface-coverage`、`notes-liveness`、`notes-supersession`、`vendor-clean` 全部绿灯 |

## 未覆盖轴

- [covered] 仓根 `CLAUDE.md` 与 `.claude/skills` 删除、门禁/测试/SURFACE_RULES/Note 互链清理 → [`checks/gates/layout-block.mjs`](../../../checks/gates/layout-block.mjs)
- [policy] 终端用户工作区指令兼容配置与上游 `vendor/dsh` 保持不变 → [`packages/company-pack/src/host/prompt/handbook.ts`](../../../packages/company-pack/src/host/prompt/handbook.ts)
