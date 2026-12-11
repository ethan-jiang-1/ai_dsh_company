# Agent Note: 开发 skill 纳入 `doc-budget` 字节上限守卫

Status: implemented

> Owns: `checks/gates/doc-budget.ts#SKILL_BYTE_CAP`
> Pin: `tests/checks/gates-negative.test.ts`
> Supersedes: 无

## 问题

仓库此前只对 `AGENTS.md`、`docs/` 与常驻 `README.md` 实施 UTF-8 字节预算，`.agents/skills/*/SKILL.md` 未纳管。结果收尾流程 skill（`close-out-definition/SKILL.md`）因在步骤与完成判据两节重复复述 `docs/policy.md` 与 `notes/README.md` 细则而膨胀至超 12 KiB，推高开发 Agent 每次加载流程技能的上下文负担。

## 决定

1. **并入既有 `checks/gates/doc-budget.ts`**：在原文档预算门禁内增加 `.agents/skills/*/SKILL.md` 字节上限 `SKILL_BYTE_CAP = 8192`（不新建 gate 文件，守住 `policy §P2` 门禁总数封顶）。
2. **目录缺失与空目录均 fail-closed**：`.agents/skills` 不存在或未扫到任何 `SKILL.md` 时直接报红，不静默跳过；`budgets` 为测试局部传入时默认通过 `checkSkills` 参数显式开关，避免误伤无关临时夹具。
3. **压缩复述而非删规则**：将 `.agents/skills/close-out-definition/SKILL.md` 中与 `docs/policy.md` §P5、`notes/README.md` 重复的细则收束为单跳链接，同时保留 `vendor/dsh` P0 铁律、8 步走查、5 项硬自查、独立盲审与六行回执等全部契约。

## 备选方案

- **新建独立的 `skill-budget.mjs` 门禁文件**：会撞 `gate-wiring` 的 `MAX_GATES` 封顶，且与 `doc-budget.mjs` 同属「开发上下文文档字节预算」职责，拆分反而分散 owner。
- **仅靠人工评审控制 skill 体积**：无机械红灯必然再次只增不减；事实证明 `close-out-definition/SKILL.md` 已在无觉察状态下长到 12.8 KiB。
- **把 `SKILL_BYTE_CAP` 设在 16 KiB 放行现状**：失去压缩动力，无法解决上下文膨胀。

## 后果

- 买到：`.agents/skills/` 单篇开发 skill 体积进入常驻机械守卫，后续增补规则须先去重或外链 `policy`/`docs`。
- 付出：编辑任何开发 skill 时若逼近 8 KiB 上限，必须整理冗余复述而非直接追加段落。
- 未覆盖缺口：`.agents/skills/*/SKILL.md` 暂不纳入 350 字符单行正文墙（`proseWallHits` 仅扫 `AGENTS.md` 与 `docs/**`），且 `.agents/skills/` 下无 `SKILL.md` 的空子目录在存在其他 skill 时不会单独报红。

## 验证

- `pnpm verify`（`doc-budget`）：单篇 `.agents/skills/*/SKILL.md` 超过 `SKILL_BYTE_CAP` 时输出 `FAIL doc-budget: ... 超开发 skill 上限 8192B`。
- `node tests/checks/gates-negative.test.ts`：覆盖 `.agents/skills` 缺失报红、空目录报红、合法大小通过与超上限报红四条分支。
- 相关交接面决策 = [2026-12-12 Note](2026-12-12-doc-budget-caps-and-handoff-green.md)（文档预算 caps / handoff 验收）。
