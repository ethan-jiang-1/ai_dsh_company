# AGENTS.md — 仓库入口链

梦之队（Dream Team）虚拟公司 DSH 插件（唯一权威 = `vendor/dsh` 钉 SHA 子模块）。`packages/company-pack/` 提供角色与 support preset（`presets/`）、只读公司手册及 host/client 扩展面。

> **身份边界**：你是维护本 repo 的开发 agent；公司角色与 preset 是被维护产物（跑在 DSH 会话里），勿混入或代执行。
> **分流**：安装使用 → [README.md](README.md) / [安装手册](_dist/安装手册.md)；接手开发 → 读下方三步。

## 开工最小路径（feature 先 Plan Mode，见 [policy §P1](docs/policy.md)）

1. **地图**：[架构总纲](docs/architecture.md) · [文档入口](docs/README.md) · [源码 handoff](docs/guides/repo-handoff.md) · [文档规范](docs/AGENTS.md)（one home per fact）。
2. **owner 合同**：角色 = [presets.md](./docs/contracts/presets.md)；host/Web = [src/README](packages/company-pack/src/README.md)；文档 = [docs/AGENTS.md](docs/AGENTS.md)；新增/搬内容 = [content-charter](./docs/contracts/content-charter.md)；机制/组合 = [profile.md](./docs/contracts/profile.md)。
   - **改前查决策理由（ADR 两步）**：① 读受影响域合同的核心 `implemented/` 与全部 `rejected/`，改文件跑 `pnpm notes:for <path>`；② 默认 `rg` 搜活跃 `notes/` 并扫 `notes/rejected/` 树（`.rgignore` 屏蔽 `/notes/archived/`，考古显式查）。
3. **验证与任务源**：最窄验证 = [tests/README.md](tests/README.md)；任务源仅用户点名 / 已批 `notes/proposed/` / 缺陷 `修复就绪`（[policy §P1-B](docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）；判据 = [_backlog 章程](_backlog/README.md)。
4. **按需指南**：[开发环](docs/guides/dev-loop.md) · [环境排障](docs/guides/run-ops.md) · [测试宪法](docs/testing.md) · [脚本索引](checks/README.md) · [orient](docs/guides/orient.md) · [notes 规范](notes/README.md)。
5. **首跑与观察窗**：fresh clone 唯一序 = [bootstrap](docs/guides/bootstrap.md)（仅跑 `pnpm verify` 的前置 install 见 bootstrap）；全量构建（[setup.ts](tools/dev/setup.ts)，须 `pnpm run setup`）当前仅认证 macOS；观察窗 = `source tools/dev/env.sh && pnpm window --detach`。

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
| [`tools/`](tools/) | operate：改世界的操作（`dev/`、`repo/`、`release/`、`lib/`、`drivers/`）；日常入口 `source tools/dev/env.sh` | [checks/README.md](checks/README.md) |
| [`_dist/`](_dist/) | 发布导出：tarball（gitignored）+ 生成式《安装手册》（唯一 tracked） | [release.md](docs/contracts/release.md) |
| `runtime/` | 运行残留（整树 gitignored，零 tracked） | [runtime.md](docs/contracts/runtime.md) |
| [`snapshots/`](snapshots/) | 回归证据资产与场景元数据 | [snapshots/README.md](snapshots/README.md) |
| [`.githooks/`](.githooks/) | 本地硬闸：`pre-commit`（vendor 铁律）与 `pre-push`（verify + 面分派） | [checks/README.md](checks/README.md) |
| [`.github/`](.github/) | CI：`fresh-clone` 等（Ubuntu + macOS） | [fresh-clone.yml](.github/workflows/fresh-clone.yml) |

## 命令表

```sh
git submodule update --init && corepack enable pnpm && pnpm install  # 引导详单见 bootstrap.md
source tools/dev/env.sh                # 双 home 兜底 + 裸 dsh 拦截 + pre-push 接线
pnpm bundle:init && pnpm run setup     # 建 dev 公司盘 + 构建 vendor/pack（须 run；全量仅认证 macOS）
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

- **研发纪律**（沿 `vendor/dsh/AGENTS.md`）：执行链/语义审 = [dev-loop](docs/guides/dev-loop.md) + [policy](docs/policy.md)；非平凡变更同 diff 带 Note（[notes/README.md](notes/README.md)）；不自造轮子，不变量进 `checks/gates/`（封顶见 [policy §P2](docs/policy.md)）并带红→绿反证；文档字节预算 = [docs/AGENTS.md](docs/AGENTS.md)。
- **vendor 铁律**（[policy §P0](docs/policy.md#p0-绝对铁律严禁改动-vendordsh) 最高宪章）：**`vendor/dsh/` 受控内容绝对零字节改动**（严禁为图方便或绕限制修改、打补丁或自造提交）。
  任何调整**只能由人类下达确定性、显性化指令触发**，且**唯一手段是经 `tools/repo/sync-dsh.ts` 与上游 RC/正式版 tag 同步**（[release.md](./docs/contracts/release.md)；Agent 禁主动提议或发起升 pin）。由 `.githooks/pre-commit`、`pnpm verify`（`vendor-pin`/`vendor-clean`/`vendor-charter`）与 `.githooks/pre-push` 强制；⚠ 禁 `git clean -x`。

## vendor 簿记

- upstream `https://github.com/deepseek-ai/deepseek-harness.git`；当前钉住：tag `dsh-v0.2.2-rc.5` = `9c2670d3bce5275e0d1610272958121af87787bb`（`_digested` 审计基线同 pin）。
