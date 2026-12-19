# Agent Note: 启动口令必须住进首个可注入面

Status: implemented

> Owns: `docs/guides/demo-scenes.md`
> Pin: `tests/tools/window-contract.spec.ts`
> Supersedes: 无

> （2026-12-19）

> 关联：铁律 = [零授权弹窗铁律](../process/2026-12-17-zero-prompt-iron-law.md) · 启动命令 = [观察窗一条命令交付](../process/2026-11-30-window-one-command-start.md) · 读取通道 = [plugin_manager 只作变更入口](../process/2026-11-30-plugin-inventory-read-path.md) · 缺陷 = `BUG-759`。

## 问题

2026-12-19 复发：用户说「启动一下这个插件」后，agent 先加载 `dsh-doc`，又调用 `plugin_manager` 三次（`list_plugins` 两次、`list_bundles` 一次），弹了三张 `danger-full-access` 审批卡。session 的 `approval/asked` 三条记录（seq 25/29/37）坐实了这是计划外技术授权。

12-16 已把「零审批启动（硬）：第一个有效动作 = 那条 bash」写进 `web-window-ops` 正文，但触发词只在正文里：根 `AGENTS.md` 没有它，skill 的 `description`（会话 available_skills 目录的摘要）也没有它。agent 按目录选 skill 时，「启动一下这个插件」只匹配到 `dsh-doc` 的 “enable a DSH plugin” 描述，没有命中 `web-window-ops`，于是先做了摸底。根因是触发词的落点晚了一层，不是零审批规则缺失。

## 决定

「启动一下这个插件」类口令必须同时住进模型最先读到的两个注入面：

- 根 `AGENTS.md` 顶部「启动口令（零审批）」：触发词、第一动作（`source tools/dev/env.sh && pnpm window --detach`；重启 `--restart --detach`）、不先调 `plugin_manager` / `cordis_inspect` / `orient` 也不加载 `dsh-doc`、不传 `sandbox_permissions`、交付行与首屏。
- `web-window-ops` 的 `description` 带同一触发词与「零审批」——它出现在会话的 available_skills 目录里，模型不必先读正文才认得。
- `tests/tools/window-contract.spec.ts` 钉住两处都有触发词与零审批。
- 模型可见面变：`snapshots/replay/company-vp-eng-prd-gate/replay/session.v4.jsonl` 用 authored keyless `--refresh` 同 diff 刷新（workspace oracle 未重写），随后该场景重放绿。
- `AGENTS.md` 的 `doc-budget` 上限 7680B → 8192B 的处置次序：① 搬——启动细则已在 demo-scenes / skill，但触发词只能住首个可注入面 `AGENTS.md`（本轮根因）；② 压——删旧第 5 行重复描述、口令块拆两行过 350 字墙后仍 8003B；③ 提额——按 12-17 先例留证。

## 备选方案

- **只改 skill 正文**：12-16 已做过，本轮照样复发——问题在到达 skill 之前。
- **加门禁扫 `approval/asked` 日志**：只有对线会话有这种日志，无 keyless 复现面，过不了 P2 门禁准入。
- **改 `plugin_manager` 的审批实现**：`vendor/dsh/` 禁区（P0），且上游测试钉住 8 个 action 各弹一次。
- **让用户点「批准」**：把技术权限裁决推给用户，正违 P4 零授权弹窗铁律。

## 后果

- 买到：任何新会话的第一层上下文里都有触发词与第一动作；skill 目录也能直接命中。两处各有会红的文本守卫，漂移先红。
- 付出：`AGENTS.md` 增 ~330B 并提额至 8192B（无可搬之处，压缩后仍超旧 7680B）；skill `description` 变长（仍在 8192B skill cap 内）。
- 不变：`plugin_manager` 审批行为、`pnpm window` 逻辑、vendor 零改。

## 未覆盖轴

- [unprovable] 新会话是否真的不再弹审批只有线上 `approval/asked` 能证；本轮已发生三张卡是它的证据。
- [covered] 两处文本的触发词与零审批纪律由 `tests/tools/window-contract.spec.ts` 钉住。

## 审查

独立只读盲审（无本会话历史，`bug759-blind-review`）：BLOCKERS 0。非阻塞建议已回填：改动面补 docs / 生成物、提额论证加厚、断言补 AGENTS 的执行命令与位置。结论：根因有 session 证据，修法把触发词送进首两层注入面，vendor 零改。

## 验证

- `pnpm test tests/tools/window-contract.spec.ts`：删掉 AGENTS.md 或 skill description 的启动词 → 红；接回 → 绿。
- `pnpm exec tsx checks/lanes/replay.e2e.ts --scenario company-vp-eng-prd-gate`：刷新前归一化日志红；authored `--refresh` 后绿。
- `pnpm verify`：`doc-budget`（AGENTS 8192 上限）/ `notes-format` / `md-links` 全绿。
