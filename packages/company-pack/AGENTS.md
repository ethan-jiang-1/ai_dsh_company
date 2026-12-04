# AGENTS.md — `packages/company-pack/` 开发规范

> 什么时候读：修改 `packages/company-pack/` 下的 host、lib、client、presets 或只读 content 时。
> 上游入口：根 [AGENTS.md](../../AGENTS.md) · 模块源码地图 = [src/README.md](./src/README.md) · 包说明 = [README.md](./README.md)。

## 1. 架构分层与导入红线（`src-layering` 门禁强守）

| 目录 | 职责与边界 | 允许依赖 |
|---|---|---|
| `src/lib/` | host/client 共享纯逻辑（零 `node:*` 内建） | 仅 `src/lib/` 与纯类型 |
| `src/host/` | Node 宿主能力（公司盘、提示词、语言桥、委派、账本、培养、命令） | `src/lib/` 与 Node/DSH 宿主包 |
| `src/client/` | 浏览器端 DSH L0/L1 原生扩展（页签、HQ、签字拦截、双语 UI） | `src/lib/` 与 `dsh.client.inject` 声明包 |
| `src/index.ts` | 包主入口（host `apply`） | `src/host/` + `src/lib/` |
| `presets/` | 角色与 support preset（`agent.cordis.yml` 含内联 `@deepseek-ai/dsh-persona` + `skills/`） | 自包含声明工具行，无 patch 继承 |
| `content/` | 只读出厂手册、模板、默认章程与状态默认值（由 `manifest.json` 登记） | 零仓库路径、零部署历史 |

- **严禁反向导入**：`client ↛ host`、`lib ↛ {host, client}`（`src-layering` 门禁强守）；**`vendor/dsh/` 绝对零字节只读**（[policy §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)：仅人类显性指令可经 `sync-dsh.mjs` 与上游同步调整）；本文件不进 `package.json` 的 `files` 白名单。

## 2. Client UI 与内容硬红线

- **Client（详情 = [client-ui.md](../../docs/contracts/client-ui.md)）**：`src/client/index.ts` 状态须在 `apply` 闭包初始化（无模块级可变单例）；禁碰 `uiConversation.groups.register('chat', ...)` / `conversation.approval.detail` / `sidebar.toggle.badge` / 无路径守卫 `.md` 预览 / 重复 `$mount` / 裸十六进制色值（用 `--dsw-*`）/ `> 500` 字重 / `1px` 中性边框。
- **双语（[company-ui-change-definition](../../.agents/skills/company-ui-change-definition/SKILL.md)）**：用户可见文案必须从首个提交配齐 `zh` 与 `en`（默认 `zh`）并走类型化字典。
- **Preset 与内容（[content-charter.md](../../docs/contracts/content-charter.md)）**：增改角色/能力/方法/模板/政策先走 [capability-addition-definition](../../.agents/skills/capability-addition-definition/SKILL.md)；全员同模型（不写 `agentOptions`），活数据仅住 `.dsh-company/`（见 [presets.md](../../docs/contracts/presets.md) / [data-model.md](../../docs/contracts/data-model.md)）；改清单/patch/preset 后跑 `pnpm gen:catalog -- --write` 更新 [package-catalog.generated.md](../../docs/reference/package-catalog.generated.md)。

## 3. 按改动面选最窄验证

改动触及**插件面**（新入口 / `inject` / host config 键 / `cordis.patch.yml`、preset 组合行 / 任何 registry 贡献）时，先过[插件五台阶对表](../../tests/failure-classes.md#插件五台阶对表)逐阶点名载体（执行次序 = [test-asset-definition](../../.agents/skills/test-asset-definition/SKILL.md)），再按下表选命令。

| 改动面 | 必跑命令 |
|---|---|
| `src/host/**` 或 `src/lib/**` | `pnpm typecheck && pnpm test`（对应 spec）+ `pnpm verify` |
| `src/client/**` 或 `locale/**` | `pnpm typecheck && pnpm test tests/client/` + `source tools/dev/env.sh && node checks/lanes/client-load.entry.mjs` |
| `presets/**` 或 `cordis.patch.yml` | `pnpm gen:catalog -- --write && pnpm verify && pnpm test tests/presets/` + `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs`（见 [preset-change-definition](../../.agents/skills/preset-change-definition/SKILL.md)） |
| `content/**` | `pnpm verify && pnpm test tests/content/` |
| 构建与发布打包 | 先 `tsc -b packages/company-pack` 再 `tsdown`（见 [bootstrap.md](../../docs/guides/bootstrap.md)）；发布前跑 `pnpm release:check` |
