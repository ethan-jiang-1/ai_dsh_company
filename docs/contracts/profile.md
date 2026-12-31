# profile · host 组合的现在时（company）

> **读法**：改 host 组合、换部署形状（Plugins 安装 vs dev）时读；路线 = 形状表 → host 行清单 → 开放点。
> 合同：部署形状与 host 行清单语义。行清单源文件（bundle 层）：
> [packages/company-pack/cordis.patch.yml](../../packages/company-pack/cordis.patch.yml)。
> 插件只读内容 = [content/](../../packages/company-pack/content)；公司状态 = `<workspace>/.dsh-company/`。
> 设计依据 = [architecture](../../notes/implemented/architecture/2026-11-10-architecture-rationale.md) §6 · [v3 原生入口](../../notes/implemented/architecture/2026-11-01-plugin-as-product-v3-native-entry.md) ·
> [启动策略](../../notes/implemented/feature/2026-11-12-startup-settings.md) · [Layer 0 净化](../../notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md)。

## 安装形状

| 形状 | 入口 | 状态 |
|---|---|---|
| **应用内安装（默认）** | DSH **Plugins** 页安装 `dsh-company-pack`（web/Desktop 同一句） | ✅ 安装句跨面；Desktop 真机未认证（[已知开放点](#已知开放点)） |
| **CLI web 自动化** | `dsh --profile company --from-default-profile web --dump-default-config` → `dsh plugin --profile company add <tgz>` | ✅ **仅 `dsh web`**；不能 `desktop` |
| **启动** | 装进哪个 profile 就启动哪个：GUI 装进 `web` → `dsh web`/Desktop；固定公司 profile → `cd <workspace> && dsh --profile company`（或 `DSH_COMPANY_HOME`） | ✅ 无 bin；`company` 不是出厂 profile，缺失时 DSH 报错（CLI 用 `--from-default-profile web` 建）；workspace 只从启动 cwd / `DSH_COMPANY_HOME` / DSH picker 解析 |
| **维护者 dev** | `source tools/dev/env.sh` → `pnpm company --no-open`（默认 pack + `plugin add file:`；缺省端口 3089，`DSH_WINDOW_PORT` 可改，URL 读启动横幅；`--link` 快速通道） | ✅ dev home = `runtime/harness-home`，差异表 = [dev-product-parity](../guides/dev-product-parity.md) |
| **通用/旧部署** | 任意 web profile 装本包 | ✅ 兼容形状；不承诺 Desktop shell |

交付形态细节：

- **一个安装 = 一个公司**；同一 home 可顺序服务多个 workspace；不同公司 = 不同 `DSH_HOME`。换项目不新建 home/重装。
- **workspace 解析**：`DSH_COMPANY_HOME` → 启动 cwd（合理项目目录）→ `<DSH_HOME>/company/settings.json`
  最近选择 → DSH Workspace picker（本包不自建 onboarding）。`/`、OS home、系统临时根（`tmpdir()` 真身）都不是 workspace；其子目录可以。Host boot 不等用户；无 workspace 时零写。
- **插件内容只读**：presets/persona/skills/host/client/`content/`；**不 seed** 手册/模板到 workspace。
- **公司状态**：`<workspace>/.dsh-company/`（`kb/`、`deliverables/`、`cultivation/`、`logs/`、`exports/`、
  `overrides/`、`startup.json` + 派生的 `startup-options.json`、`bundle.json` v3）。workspace 根无本包写出的文件。
- **home 治理**：sessions/凭据/workspace 登记/lease/`company/methods|ledger|identity/`；方法层与 presented 账本不入模型可写区（见 [data-model](./data-model.md)）。
- **profile 不是隔离单位**：数据隔离靠独立 `DSH_HOME`；同 home 多 profile 共享 sessions/凭据/方法层/账本/workspace 登记。
- **安装三成功**：完成页 **Enable now**（CLI `dsh plugin --profile <p> add` 默认启用）→ dependency + enabled → `dsh.profile.bundles`；只“已安装”不生效，重启无 `did not activate`/`skipping profile bundle` 才算挂上。
- **核对安装走免审批读**（[read-path Note](../../notes/implemented/process/2026-11-30-plugin-inventory-read-path.md)）：`--dump-config` 里数 `company-pack`、读该 profile 的 `package.json` / `cordis.patch.yml`，或 `cordis_inspect_query`（host `Config.listConfigs`）。`plugin_manager` 对每个 action（含 `list_*`）都按变更要 `danger-full-access` 审批，只作变更入口——读清单别拿它当只读工具。

## host 行清单（bundle 层）

| 行 | 语义 | 状态 |
|---|---|---|
| `agent-preset-registry`（替换出厂行；default: ceo） | 每个 preset（公司角色 + support）各一行 `agent-preset` 声明（`presets/<role>/agent.cordis.yml` 经 `dsh.bundle.patch` 数组并入） | ✅ dump 实测在列 |
| `session-persistence-jsonl` | 会话持久化；team 激活前提 | ✅（base 已有） |
| `agent-team` + `tool-agent-team`（base） | 任务板与精准 `team/mode`（6 高管自动开、support 禁 `team_task_*`） | ✅ |
| `ui-agent-team`（disabled） | 禁用前端团队壳（保零技术噪声，不影响 Host 投影） | ✅ |
| `company-client`（insert，`dsh-company-pack`） | 本包 host/client 入口：签字、工作区门、培养、盘自举、workspace、`systemPrompt`、`/req` `/prd` `/delivery` `/deliverables` `/company-settings` `/company-diagnostics`、账本、语言桥、Layer 0 净化（含 `ui-agent-team`/`skill-office`/`permission`）、右栏与 HQ | ✅ bundle 自带（[host-and-lib](host-and-lib.md) · [client-ui](client-ui.md)） |
| `time-context`（preset 内声明） | 日期通道（Asia/Shanghai） | ✅ |
| `tool-present`（6 高管 preset 内声明） | 交付物声明（deliverables 卡片；support 预设与 host 平面不挂载） | ✅ |

工具行走 preset 自包含组合（[architecture Note](../../notes/implemented/architecture/2026-11-10-architecture-rationale.md) §6）。
**会话全文检索不挂**（[Note](../../notes/implemented/architecture/2026-12-01-session-search-unmounted.md)：`searchSessions` reconcile 超时）——组合无 `company-session-search`，host `session/search` 保持 `openAt: never`。
**无 profile patch registrar**：旧 `company-workspace-register` 行忽略告警，不写新行。

## 项目启动策略（workspace 级）

- **读写与作用域**：`.dsh-company/startup.json`（人改：`productType` / `deliveryMode` / `wiki`，`null` = 自动）+ 派生的 `startup-options.json`（host 枚举可用产品类型/交付模式与 `wikiCheck`）。workspace 锚定会话所在项目（Lead cwd / 子会话继承 parent cwd / 无 cwd 时回退 boot workspace）。
- **控制与注入通道**：UI 经 `workspaceFiles` 读、经 `/company-settings set|reset|show` 写（`set <field> auto` 清空；字面值 `auto` 用双引号，如 `set wiki "auto"`）；`company:startup-settings`（order 501）活读注入、全自动为空串、support preset 跳过。
- **`wiki` 指针校验**：本地目录指针（可绝对路径或在 workspace 外，不收 URL），host 核验三项——目录存在、是目录、存在普通文件 `index.md`（symlink 判真实目标）。结果落 `startup-options.json` 的 `wikiCheck`（带 `checkedAt`，盘上变更时重派生）；面板与 `/company-settings show` 点名失效原因，且仅当检查匹配当前值并带 `checkedAt` 时给出结论。
- **`wiki` 注入档位与资产**：workspace 内 = 可写并附 ingest 回写纪律；workspace 外 = 只读且禁试写；失效 = 警示并要求先修。模板住 `content/wiki-template/`（拷贝即用，不进 manifest）；使用协议住 `presets/_shared/wiki/skills/consulting-the-knowledge-map/`（六角色共享，按需加载）。

## 已知开放点

- `plugin add` 的行注册顺序：pnpm 成功后 CLI 才写 bundles 列表——中途失败就重跑 `plugin add` 并用 `plugin list` 核状态；不要手写 `dsh.profile.bundles`。
- **Team 与 Subagent 背压**：0.2.2 合流后旧 `maxMembers`/`maxMessageBytes` 键已退役，子代理并发由上游 `subagent` 与 preset 管理。
- **Desktop**：安装句同 Plugins 页；本机无 Desktop 壳，只做文档与 client 组合矩阵，不冒充真机验证。
