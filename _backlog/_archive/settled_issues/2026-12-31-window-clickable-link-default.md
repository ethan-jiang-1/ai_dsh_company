---
status: 已结
opened: 2026-12-31
---

# 推敲：观察窗 READY URL 在浏览器对话中默认输出可点击链接

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent (Standards+Spec)
>
> **结论/去向**：note — [2026-12-15-window-handoff-source-gate.md](../../../notes/implemented/process/2026-12-15-window-handoff-source-gate.md)（已同步更新 7 处交付链文件与回归单测）

**问题与期望结果：** 提交 `d44d56c3` 已把观察窗交付规范调整为“聊天页与 READY URL 同 host 时直接给可点击 Markdown 链接”，但在 2026-12-31 实测中，用户在浏览器对话里说「重新启动一下这个插件」时，Agent 依然退回输出了代码块（`READY http://127.0.0.1:…`）。期望：在浏览器对话里启动/重启观察窗后，Agent 默认直接输出单行可点击 Markdown 链接（主链 `127.0.0.1` + 同行 `localhost` 备链，不放代码块、不截断 token），仅把“复制到地址栏”降级为遇到 `403 forbidden` 时的兜底。

**当前情况：** 已完成上游源码核对（`api-request-trust.ts` / `loopback-hostname.ts` / `browser-auth.ts`）、运行中实例 `51537` 端口 `same-site` / `cross-site` 实测，以及 `snapshots/replay/` 与 `doc-budget` 核对（仓库根 `AGENTS.md` 零重放快照引用，字节预算余量 >1KB）。Repo Owner 已裁决采用**单行双链 + 同步修改 `AGENTS.md` 第 9 行**。

**未决问题：** 无（方案已定性，待用户口头授权开工实施）。

**下一步：** 获得实施授权后落地 7 处文件改动，跑红→绿单测与 `pnpm verify`，同变更归档本卡。

## 范围与排除项

- **范围**：
  1. [`.agents/skills/web-window-ops/SKILL.md`](../../../.agents/skills/web-window-ops/SKILL.md)（仅改正文，不动 frontmatter `description`，避免扰动 `<available_skills>` 与重放快照）；
  2. [`AGENTS.md`](../../../AGENTS.md) 第 9 行（堵死首个注入面对整行 `READY` 代码块的诱导）；
  3. [`tools/lib/core/window-contract.ts`](../../../tools/lib/core/window-contract.ts)（更新 `WINDOW_HANDOFF_NOTICE`，保持最后一行 `READY <url>` 机械锚点不变）；
  4. [`tools/dev/window.ts`](../../../tools/dev/window.ts)（同步 `--help`）；
  5. [`docs/guides/demo-scenes.md`](../../../docs/guides/demo-scenes.md)（同步 §前置）；
  6. [`tests/tools/window-contract.spec.ts`](../../../tests/tools/window-contract.spec.ts)（更新断言并做红→绿反证）；
  7. [`notes/implemented/process/2026-12-15-window-handoff-source-gate.md`](../../../notes/implemented/process/2026-12-15-window-handoff-source-gate.md)（主 owner Note 同步现行事实）。
- **排除项**：不改 `vendor/dsh/` 来源策略；不改 `pnpm window` 的最后一行 `READY <url>` 机械锚点；不动公司插件产品代码。

## 已知与未决

- 历史 ADR 与否决边界核对（`pnpm notes:for .agents/skills/web-window-ops/SKILL.md` + `notes/rejected/` 目录树）：
  - 主 owner 为 [`2026-12-15-window-handoff-source-gate.md`](../../../notes/implemented/process/2026-12-15-window-handoff-source-gate.md)；关联 [`2026-12-19-startup-trigger-earliest-injectable.md`](../../../notes/implemented/bug-fix/2026-12-19-startup-trigger-earliest-injectable.md)（守住启动口令与零审批）。
  - `notes/rejected/` 全树核对无冲突否决项。

## 方案与取舍

- **裁决（Repo Owner，2026-12-31）**：采用**同行双链可点 Markdown**（`[打开梦之队总部](http://127.0.0.1:<port>/?token=…)` + 括号内 `localhost` 备链）+ **同步改 `AGENTS.md` 第 9 行**。
  - **为什么选同行双链**：Agent 上下文天然拿不到浏览器 `location.host`，单链在 `localhost` 聊天页首点必见 403；同行双链不增加视觉噪音，且实测 `127.0.0.1` 与 `localhost` 同站均放行、`launchToken` 可复用。
  - **为什么改 `AGENTS.md` 第 9 行**：`BUG-759` 已证明首个注入面决定模型默认动作；实查 `snapshots/replay/` 不引用仓库根 `AGENTS.md`，`doc-budget` 仍有 >1KB 余量，修改成本极低而防复发收益最高。
  - **放弃的备选**：① 维持“不确定就退回代码块”（实测永远退回代码块）；② 仅给单链（`localhost` 用户首点踩 403）；③ 修改 `vendor/dsh/` 来源围栏（违 P0 铁律与安全防线）。

## What 契约

- **Current -> Desired**：浏览器对话启动观察窗时因“拿不到 host 判定不确定”默认落回 `READY` 代码块 → 默认直接交付同行可点击 Markdown 链接（`127.0.0.1` 主链 + `localhost` 备链，禁代码块、禁截断 token），仅将复制地址栏保留为真跨站 `403 forbidden` 兜底。
- **失败路径 User Stories**：① 聊天页在 `https://` 或远端反代点开见 `403 forbidden` → 按附带 1 句兜底指引右键复制链接到新标签页地址栏打开；② 任一文档/提醒漂移回“不确定就放代码块” → `tests/tools/window-contract.spec.ts` 立即变红。
- **Schema / 硬不变量**：`deliveryOutput(url)` 最后一行永远严格为 `READY ${url}`；`AGENTS.md` 启动口令零审批守卫与 `doc-budget`（≤8960B）不变；`SKILL.md` frontmatter `description` 零改动。
- **预约定公开 Seam**：`tests/tools/window-contract.spec.ts`（抓提醒文本、技能正文、runbook 与 `AGENTS.md` 漂移；漏线上真实模型是否遵守提示词；耗时 <2s）。
- **Out of Scope**：不修改 `vendor/dsh/`、不修改 `pnpm window` 启动流程或探针逻辑。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test tests/tools/window-contract.spec.ts` | `WINDOW_HANDOFF_NOTICE`、`SKILL.md`、`AGENTS.md`、`demo-scenes.md` 全部明确默认可点击 Markdown 链接（含 `localhost` 备链与 `403` 兜底），且 `deliveryOutput` 末行仍为 `READY <url>` | 删掉 `SKILL.md` / `WINDOW_HANDOFF_NOTICE` 中的可点击链接或 `localhost` 备链要求即红 |
| `pnpm verify` | `doc-budget`、`md-links`、`notes-format`、`backlog-liveness`、`replay-fixture-freshness` 全绿 | `AGENTS.md` 超预算或 Note/链接断链即红 |

## 关闭条件

- 7 处文件改动落树、`tests/tools/window-contract.spec.ts` 红→绿与 `pnpm verify` 全绿、完成独立语义核查后同变更归档至 `_archive/settled_issues/`。

## 落地证据

- 改了哪些系统面（路径）：`AGENTS.md`、`.agents/skills/web-window-ops/SKILL.md`、`tools/lib/core/window-contract.ts`、`tools/dev/window.ts`、`docs/guides/demo-scenes.md`、`tests/tools/window-contract.spec.ts`、`notes/implemented/process/2026-12-15-window-handoff-source-gate.md`。
- 实跑命令与结果：`pnpm test tests/tools/window-contract.spec.ts`（11/11 PASS）、`pnpm window --help`（确认可点击双链说明）、`pnpm verify` 全绿、Standards+Spec 独立盲审均为 `BLOCKER=0`。
