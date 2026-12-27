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

- **严禁反向导入**：`client ↛ host`、`lib ↛ {host, client}`，客户域依赖图（`src-layering`）、NodeNext 类型导出（`pack-shape`）、type-aware `oxlint`；`as unknown`/默认导出/导出 JSDoc 由 `company-static-audit` 的 R3/R6 棘轮守（新代码 0，旧基线只降不升；计数唯一家 = `checks/lib/static-audit-baselines.json` 与 `checks/lib/no-unknown-casts-baseline.json`）；**`vendor/dsh/` 绝对零字节只读**（[policy §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；本文件不进 `files`。
- **注释与串红线**（`company-static-audit` R4）：注释写 why/不变量/边界（留 `BUG-NNN` 锚点须写清不变量）；禁死代码注释、裸 `// BUG-NNN`、`TODO`/`FIXME` 与轮次流水；运行时串禁含 `BUG-NNN`。

## 2. Client UI 与内容硬红线

- **Client（[client-ui.md](../../docs/contracts/client-ui.md)）**：状态在 `apply` 初始化；禁碰 `uiConversation.groups.register('chat', ...)` / `conversation.approval.detail` / `sidebar.toggle.badge` / 无守卫 `.md` / 重复 `$mount` / 裸十六进制（用 `--dsw-*`）/ `> 500` 字重 / `1px` 中性边框。
- **双语（[company-ui-change-definition](../../.agents/skills/company-ui-change-definition/SKILL.md)）**：可见文案须同 diff 配齐 `zh` 与 `en`（默认 `zh`）。
- **Preset 与内容（[content-charter.md](../../docs/contracts/content-charter.md)）**：增改先过 [capability-addition-definition](../../.agents/skills/capability-addition-definition/SKILL.md)；全员同模型，活数据住 `.dsh-company/`（[presets.md](../../docs/contracts/presets.md) / [data-model.md](../../docs/contracts/data-model.md)）；改清单或 preset 后跑 `pnpm gen:catalog -- --write`。

## 3. 按改动面选最窄验证

改动触及**插件面**（新入口 / `inject` / host config 键 / `cordis.patch.yml`、preset 组合行 / 任何 registry 贡献）时，先过[插件五台阶对表](../../tests/failure-classes.md#插件五台阶对表)逐阶点名载体（执行次序 = [test-asset-definition](../../.agents/skills/test-asset-definition/SKILL.md)），再按下表选命令。

| 改动面 | 必跑命令 |
|---|---|
| `src/host/**` 或 `src/lib/**` | `pnpm typecheck && pnpm test`（对应 spec）+ `pnpm verify` |
| `src/client/**` 或 `locale/**` | `pnpm typecheck && pnpm test tests/client/` + `source tools/dev/env.sh && tsx checks/lanes/client-load.entry.ts` |
| `presets/**` 或 `cordis.patch.yml` | `pnpm gen:catalog -- --write && pnpm verify && pnpm test tests/presets/` + `source tools/dev/env.sh && tsx checks/lanes/preset.entry.ts`（见 [preset-change-definition](../../.agents/skills/preset-change-definition/SKILL.md)） |
| `content/**` | `pnpm verify && pnpm test tests/content/` |
| 构建与发布打包 | 先 `tsc -b packages/company-pack` 再 `tsdown`（见 [bootstrap.md](../../docs/guides/bootstrap.md)）；发布前跑 `pnpm release:check` |
