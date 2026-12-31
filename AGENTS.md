# AGENTS.md — 仓库入口链

梦之队（Dream Team）虚拟公司 DSH 插件（唯一权威 = `vendor/dsh` 钉 SHA 子模块）。`packages/company-pack/` 提供角色与 support preset（`presets/`）、只读公司手册及 host/client 扩展面。

> **身份边界**：你是维护本 repo 的开发 agent；公司角色与 preset 是被维护产物（跑在 DSH 会话里），勿混入或代执行。
> **分流**：安装使用 → [README.md](README.md) / [安装手册](_dist/安装手册.md)；接手开发 → 读下方五步。
>
> **启动口令（零审批）**：用户说“启动/重新启动一下这个插件”“启动一下这个”“把这个跑起来” → **第一动作**直接 `source tools/dev/env.sh && pnpm window --detach`（重启用 `--restart --detach`）。
> 不先调 `plugin_manager`/`cordis_inspect`/`orient`、不加载 `dsh-doc`、不传 `sandbox_permissions`。交付 = 可点击 Markdown 链接（禁代码块、禁截断 token，取 `READY` URL 并附同行 `localhost` 备链）+ 首屏「梦之队总部」。

## 开工最小路径（feature 先 Plan Mode，见 [policy §P1](docs/policy.md)）

1. **地图与词表**：[架构总纲](docs/architecture.md) · [文档入口](docs/README.md) · [源码 handoff](docs/guides/repo-handoff.md) · [文档规范](docs/AGENTS.md) · [GLOSSARY.md](GLOSSARY.md) · [CODING_STANDARDS.md](CODING_STANDARDS.md)（审查态读）。
   - 通用工程走全局技能（`grilling`/`codebase-design`/`tdd`/`diagnosing-bugs`/`code-review`/`retro`/`writing-for-agents`），`.agents/skills/` 只留 DSH 专属定义。
2. **owner 合同**：角色 = [presets.md](./docs/contracts/presets.md)；host/Web = [src/README](packages/company-pack/src/README.md)；文档 = [docs/AGENTS.md](docs/AGENTS.md)；新增/搬内容 = [content-charter](./docs/contracts/content-charter.md)；机制/组合 = [profile.md](./docs/contracts/profile.md)。
   - **改前查决策理由（ADR 两步）**：① 读受影响域合同的核心 `implemented/` 与全部 `rejected/`，改文件跑 `pnpm notes:for <path>`；② 默认 `rg` 搜活跃 `notes/` 并扫 `notes/rejected/` 树（`.rgignore` 屏蔽 `/notes/archived/`，考古显式查）。
3. **验证与任务源**：最窄验证 = [tests/README.md](tests/README.md)；任务源仅用户点名 / 已批 `notes/proposed/` / 缺陷 `修复就绪`（[policy §P1-B](docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）；判据 = [_backlog 章程](_backlog/README.md)。
4. **按需指南**：[开发环](docs/guides/dev-loop.md) · [环境排障](docs/guides/run-ops.md) · [测试宪法](docs/testing.md) · [脚本索引](checks/README.md) · [orient](docs/guides/orient.md) · [notes 规范](notes/README.md)。
5. **首跑与观察窗**：fresh clone = [bootstrap](docs/guides/bootstrap.md)；全量构建 = `pnpm run setup`；观察窗 = [web-window-ops](.agents/skills/web-window-ops/SKILL.md)（启动口令见上）。

## 布局（新增根部目录须先与维护者商定）

| 目录 | 定位与职责 | 入口 |
|---|---|---|
| [`.agents/skills/`](.agents/skills/) | 完成定义 skill 与 `web-window-ops`（目录即清单） | 目录即清单 |
| [`packages/company-pack/`](packages/company-pack/) | 唯一自写包：`presets/`、`cordis.patch.yml`、`src/`、`content/`；无 bin/启动器 | [pack AGENTS](packages/company-pack/AGENTS.md) · [src/README](packages/company-pack/src/README.md) |
| `company-workspace/` | dev 公司盘（gitignored）：仅 `.dsh-company/`，由 `pnpm bundle:init` 建 | [bootstrap](docs/guides/bootstrap.md) |
| `vendor/dsh/` | DSH 源码 submodule（钉 SHA，受控内容只读零改动） | 见「vendor 铁律」 |
| [`docs/`](docs/) | 现行架构、合同、指南与查表（只写 now，随代码同 diff 更新） | [docs/README.md](docs/README.md) · [docs/AGENTS.md](docs/AGENTS.md) |
| [`notes/`](notes/) | Agent Notes：`{lifecycle}/{class}/` 决定+备选+后果；归档封存 | [notes/README.md](notes/README.md) · [AGENTS](notes/AGENTS.md) |
| [`_backlog/`](_backlog/) | 上游推敲层：`issues/`、`bugs/`、`research/`、`methods/`、`_archive/` + `triggers.md` | [_backlog/README.md](_backlog/README.md) · [_backlog/AGENTS.md](_backlog/AGENTS.md) |
| [`checks/`](checks/) | judge：会拦人的判断（`gates/`、`lanes/`、`audit/`、`lib/`） | [checks/AGENTS.md](checks/AGENTS.md) · [checks/README.md](checks/README.md) |
| [`tests/`](tests/) | keyless 回归（真模型/浏览器不进；layering 守卫） | [tests/README.md](tests/README.md) |
| [`probes/`](probes/) | show：给人看的证据（`analyze/`、`browser-visual/`、`lib/`） | [checks/README.md](checks/README.md) |
| [`tools/`](tools/) | operate：操作脚本（`dev/`、`repo/`、`release/`、`deploy/`、`sim/`、`lib/`、`drivers/`） | [tools/AGENTS.md](tools/AGENTS.md) |
| [`_dist/`](_dist/) | 发布导出：tarball（gitignored）+ 生成式《安装手册》（唯一 tracked） | [release.md](docs/contracts/release.md) |
| `runtime/` | 运行残留（整树 gitignored，零 tracked） | [runtime.md](docs/contracts/runtime.md) |
| [`snapshots/`](snapshots/) | 回归证据资产与场景元数据 | [snapshots/README.md](snapshots/README.md) |
| [`.githooks/`](.githooks/) | 本地硬闸：`pre-commit`（vendor 铁律）与 `pre-push`（verify + 面分派） | [checks/README.md](checks/README.md) |
| [`.github/`](.github/) | CI（Linux 认证；本地 macOS） | [fresh-clone.yml](.github/workflows/fresh-clone.yml) |

## 命令表

```sh
# 首跑唯一序 = docs/guides/bootstrap.md §一（本表不复述，避免双份）
source tools/dev/env.sh                # 双 home 兜底 + 裸 dsh 拦截 + pre-push 接线
source tools/dev/env.sh && pnpm window --detach # dev 观察窗（READY 即 URL；--stop 停窗）
pnpm verify && pnpm test
pnpm typecheck                         # 全部 tsconfig 面（清单 = tests/README.md 验证分层）
pnpm release --check                   # 发布就绪（dist 与源码指纹）
source tools/dev/env.sh && pnpm orient # 运行态全景（keyless；凭据住 <home>/.credentials.yaml）
pnpm diagnose --session <slug>/<id>    # 会话失败摘要
pnpm notes:for <path>                  # 按路径查活跃主 owner 与 rejected 护栏（考古加 --archived）
source tools/dev/env.sh && tsx checks/lanes/preset.entry.ts  # preset 真挂载检查
```

- 全部脚本 = [命令参考](docs/reference/commands.md)；触发/成本/状态 = [checks/README.md](checks/README.md)；观察窗排障 = [run-ops](docs/guides/run-ops.md)；**push 走 `ssh.github.com:443`**。
- **DSH 三实体 & 术语**：① 唯一权威 = `vendor/dsh/`（钉 SHA 只读，运行用 `pnpm dsh`）；② 裸 `dsh` = 日用全局安装（需显式 `command dsh`）；③ 外部研究树 = [external](./docs/reference/external.md)。术语 = [glossary](./docs/reference/glossary.md)。

## 纪律与 vendor 铁律

- **研发纪律**（沿 `vendor/dsh/AGENTS.md`）：执行链/语义审 = [dev-loop](docs/guides/dev-loop.md) + [policy](docs/policy.md)；非平凡变更同 diff 带 Note（[notes/README.md](notes/README.md)）；不变量进既有门禁（封顶见 [policy §P2](docs/policy.md)）并带红→绿反证。
- **vendor 铁律**（[policy §P0](docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）：**`vendor/dsh/` 受控内容零字节改动**，仅人类显性指令经 `tools/repo/sync-dsh.ts` 同步上游 tag（[release.md](./docs/contracts/release.md)；Agent 禁主动提议升 pin）。由 `pre-commit` / `pnpm verify`（`vendor-pin` 等）/ `pre-push` 强守；⚠ 禁 `git clean -x`。

## vendor 簿记

- upstream `https://github.com/deepseek-ai/deepseek-harness.git`；当前钉住：tag `dsh-v0.3.0-rc.4` = `22a53e17f6b4c38096bfa655da76c46f2f9887b3`。`_digested/` 为仓外审计资料，不随 pin 同步：基线可能落后于当前 pin，机制以 `vendor/dsh/` 为准（口径见 [external](./docs/reference/external.md)）。
