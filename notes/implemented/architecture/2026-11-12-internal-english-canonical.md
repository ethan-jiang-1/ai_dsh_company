# Agent Note: 内部全英文 canonical + 表达层双语

Status: implemented

> Owns: `packages/company-pack/content/AGENTS.md`
> Pin: 无 — 英文单份是写作纪律，没有「违规即红」的单一检查点；`delivery-mode-sources` 只守交付模式词表
> Supersedes: 无

> （产品层英文 canonical：persona / methods / templates / state 均已落英文单份并由英文守卫测试锁定；I2 注释/日志与 I3 开发者文档经用户 2026-11-12 明确排除；2026-11-30 从 `notes/proposed/` 毕业）
> 批准：用户 2026-11-12「同意你的想法……要么就全英文」
> 上游：[问题卡](../../../_backlog/_archive/settled_issues/2026-11-12-internal-english-canonical.md)

> 关联：表达层双语（UI / 角色显示名 / 命令回执）见 [表达层双语 Note](../feature/2026-11-12-bilingual-company.md) 与 [实施 Note](../feature/2026-11-12-i18n-expression-role-pilot.md)。

## 决定

1. **内部产品层英文单份 canonical**：代码标识符、preset id、角色 id、全部 11 个 preset persona、方法包（`content/methods/`、`content/product-types/`、`content/delivery-modes/`）、交付模板（`content/templates/`）与出厂状态文件（`content/state/`）统一收敛为英文单份，不建 `content/zh` + `content/en` 双份副本。
2. **表达层与内部分离**：用户可见 UI 文案、角色显示名、命令回执与模型回复语言走表达层双语（`locale.preference`，默认 `zh`）；preset picker 保持英文品牌名 `name` + 中英混排一行 `description`（support preset 为英文）。
3. **范围边界（用户 2026-11-12 裁定）**：I2（源码内部注释、开发者日志、测试标题）与 I3（仓库内部开发者文档与 Notes）不做全量英文迁移，不作为产品交付验收条件。

## 备选方案

- **中英双份 `content/` 目录或双份 preset id**：增加 2× 维护面并必然产生翻译漂移，违背单一事实源。
- **强制将全仓历史开发文档与中文代码注释一并翻英（I2/I3）**：收益极低且会引发大规模无关 diff；经用户 2026-11-12 明确收窄后排除。

## 后果与现行载体

- 模型侧常驻提示面（persona / methods / templates / state）全部为单份英文 canonical，避免中英混杂并显著降低常驻 token 占用。
- 现行机械守卫：`tests/presets/persona-english.spec.ts`、`tests/presets/internal-english.spec.ts`、`tests/content/methods-english.spec.ts`、`tests/content/template-english.spec.ts`、`tests/content/state-english.spec.ts`，以及 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) R2（`src/client` 零硬编码 CJK + `src/lib`/`src/host` 棘轮）。

## 验证

- `pnpm test tests/presets/persona-english.spec.ts tests/presets/internal-english.spec.ts tests/content/methods-english.spec.ts tests/content/template-english.spec.ts tests/content/state-english.spec.ts`：全部通过（persona、methods、templates、state 零中文回流）。
- `pnpm lint`：`company-static-audit.mjs --strict` 校验 R2 棘轮 0 violations。
