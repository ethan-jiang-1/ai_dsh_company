# AGENTS.md — 仓库入口链

梦之队（Dream Team）虚拟公司 DSH 插件（DSH 唯一权威 = `vendor/dsh` 钉 SHA 子模块）。`packages/company-pack/` 提供角色与 support preset（清单 = `packages/company-pack/presets/`）、只读公司手册及 host/client 扩展面。

> **身份边界**：你是维护本 repo 的开发 agent；公司角色与 support preset 是被维护的产物（跑在 DSH 会话里），勿混入角色或代执行公司手册。
> **分流**：安装使用 → [README.md](README.md) / [安装手册](_dist/安装手册.md)；接手开发 → 读下方三步开工。

## 开工最小路径（feature 先 Plan Mode，见 [policy §P1](docs/policy.md)）

1. **读地图（1 跳）**：[架构总纲](docs/architecture.md) · [文档入口](docs/README.md) · [源码 handoff](docs/guides/repo-handoff.md) · [决策台账](docs/decisions.md)。
2. **读 owner 合同（1 跳）**：角色内容 = [presets.md](./docs/contracts/presets.md)；host/Web 代码 = [src/README](packages/company-pack/src/README.md)；文档 = [docs/AGENTS.md](docs/AGENTS.md)；新增/搬内容 = [content-charter](./docs/contracts/content-charter.md)；机制/组合 = [profile.md](./docs/contracts/profile.md)。
3. **选最窄验证**：[tests/README.md](tests/README.md)「改动面 → 最窄检查」。

- **任务源**：用户点名或已批 RFC（`notes/proposed/` 含「批准：」）；`待落地` 卡不是任务源；唯一例外 = 缺陷卡 `修复就绪` 自授权（[policy §P1-B](docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）。
- **落地/修复判据**：系统面可验证变更 + 实跑红→绿证据 + 可对账提交；只写 RFC/翻状态/`git mv` 不算（门禁 = `fix-evidence`；细则 = [_backlog 章程](_backlog/README.md)）。
- **按需扩展**：[开发环](docs/guides/dev-loop.md) · [环境排障](docs/guides/run-ops.md) · [测试宪法](docs/testing.md) · [脚本索引](checks/README.md) · [orient](docs/guides/orient.md) · [notes 规范](notes/README.md)。
- **五条高频命令**：`pnpm run setup`（[setup.mjs](tools/dev/setup.mjs)；须带 `run` 避 pnpm 内建遮蔽）、`source tools/dev/env.sh && pnpm window`（起观察窗，尾行 `READY <url>`；dev-only，产品入口 = `dsh --profile company`）、`pnpm verify`、`pnpm test`、`pnpm typecheck`。
- **首跑与验收**：fresh clone 唯一序 = [bootstrap](docs/guides/bootstrap.md)（全量构建当前仅认证 macOS；仅跑 `pnpm verify` 需先 `pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts`）；首跑验收 = [tests/README.md](tests/README.md)。

## 布局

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
| [`tools/`](tools/) | operate：改世界的操作（`dev/`、`repo/`、`release/`、`lib/`、`drivers/`）；日常入口 `source tools/dev/env.sh`，启动 overlay 住 `dev/overlays/` | [checks/README.md](checks/README.md) |
| [`_dist/`](_dist/) | 发布导出：tarball（gitignored）+ 生成式《安装手册》（唯一 tracked） | [release.md](docs/contracts/release.md) |
| [`runtime/`](runtime/) | 运行残留（默认 gitignored）：`harness-home`、`pw-browsers`、`web-logs` | [runtime/README.md](runtime/README.md) |
| [`snapshots/`](snapshots/) | 回归证据资产与场景元数据 | [snapshots/README.md](snapshots/README.md) |

## 命令表

```sh
git submodule update --init            # 拉下 vendor/dsh（已钉 tag）
corepack enable pnpm && pnpm install   # workspace 解析；全配方见 docs/guides/bootstrap.md
source tools/dev/env.sh                # 双 home 兜底 + 裸 dsh 拦截 + pre-push 接线
pnpm bundle:init                       # fresh clone 建 dev .dsh-company/（已有盘不动）
pnpm run setup                         # 全量构建 vendor + company-pack（须带 run）
source tools/dev/env.sh && pnpm window # 起观察窗并自检；READY 即 URL
pnpm verify                            # 结构门禁（唯一源 = checks/gates/）
pnpm test                              # keyless 回归（不进真模型/浏览器）
pnpm typecheck                         # pack 两面 + tests/{client,host,lib,content,repo,contract,tools,session,evidence,ui,presets}
pnpm release --check                   # 发布就绪（dist 与源码指纹）
source tools/dev/env.sh && pnpm orient # 运行态全景（keyless 只读）
pnpm diagnose --session <slug>/<id>    # 会话失败摘要（只读）
pnpm dsh --profile headless "hi"       # 源码起会话（需 DEEPSEEK_API_KEY）
source tools/dev/env.sh && node checks/lanes/preset.entry.mjs  # preset 真挂载检查
```

- 全部脚本见 [命令参考](docs/reference/commands.md)，触发/成本/状态见 [checks/README.md](checks/README.md)——勿在本文件复述清单。
- Web 观察窗与现场运维见 [演示 runbook](./docs/guides/demo-scenes.md#前置本机) 与 [run-ops](docs/guides/run-ops.md)（先 `source tools/dev/env.sh`，端口从横幅读）；**push 走 `ssh.github.com:443`**。

## 密钥与 DSH 三实体

- **密钥**：住凭据库 `<home>/.credentials.yaml`（非环境变量），自检 = `source tools/dev/env.sh && pnpm orient`；按 home 隔离，永不提交。
- **① 唯一权威 = `vendor/dsh/`**（钉 SHA 只读，机制核对一律 `pnpm dsh`）；**② 裸 `dsh`** = 日用全局安装（已被 `tools/dev/env.sh` 拦截，日用跑 `command dsh`）；**③ 外部研究树** = 只读宿主（[external](./docs/reference/external.md)）。术语直达 = [glossary](./docs/reference/glossary.md)。

## 纪律与 vendor 铁律

- **研发纪律**（沿 `vendor/dsh/AGENTS.md`）：执行链/语义审 = [dev-loop](docs/guides/dev-loop.md) + [policy](docs/policy.md)；文档预算（`DOC_BYTE_BUDGETS`）= [docs/AGENTS.md](docs/AGENTS.md)；非平凡变更同 diff 带 Note（[notes/README.md](notes/README.md)）；最小真检查与分层 = [testing.md](docs/testing.md)；机械不变量进 `checks/gates/`（总数封顶见 [policy §P2](docs/policy.md)）并带红→绿反证；不自造轮子，优先用 DSH 现成载体。
- **vendor 铁律**（`pnpm verify` 双门禁强制）：**`vendor/` 下受控内容零字节改动**（HEAD == 簿记 SHA + 工作树干净）；允许面与三条正路见 [release.md §vendor 政策](./docs/contracts/release.md)；⚠ 禁 `git clean -x`。

## vendor 簿记

- upstream `https://github.com/deepseek-ai/deepseek-harness.git`；当前钉住：tag `dsh-v0.2.1-rc.5` = `b830ec950faba0a46dda564be3e2d854afed94f1`（`_digested` 审计基线同 pin）。
