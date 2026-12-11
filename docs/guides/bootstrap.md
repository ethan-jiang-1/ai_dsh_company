# 冷启动引导（clean checkout → 可跑通）

> 性质：指南层 runbook——[开发环](./dev-loop.md)管「一笔任务怎么走」，本篇管「环境怎么立起来」。
> 何时读：新 clone、重建 dev home、vendor 换 tag、任何「跑不起来」的第一站。
> 机制结论以 `vendor/dsh` 钉住基线为权威；本篇面向源码维护者，收件人安装 = [_dist/安装手册.md](../../_dist/安装手册.md)。

## 先选形状（真插件安装 vs 维护者 dev）

| | **真插件安装** | **维护者 dev** |
|---|---|---|
| 适用 | 给别人用、跨机器/跨部署 | 在本机隔离环境里跑本仓库的当前代码 |
| 前置 | 有 `dsh` 运行时 + tarball；不需要本仓库 | 本仓库 + pinned vendor + Node/pnpm；按本节构建 |
| 数据落点 | 新 `DSH_HOME` + 用户 workspace 的 `.dsh-company/`（身份/产物；home 只运行时+治理） | dev 用 `runtime/harness-home` + 仓内 `company-workspace/.dsh-company/` |
| 首启 | Plugins/CLI 装 bundle → `dsh --profile company` → workspace 解析/登记/状态只补缺 | dev 用 `pnpm company --no-open`（构建 + pack + 安装 + exec） |
| 升级 | 换 profile 包后重启（workspace v3 身份；状态只补缺） | 拉代码 + 重跑 `pnpm company`（构建 + 重装 tarball） |
| 删除 | `plugin remove` + 删 home | 手工删 dev home/workspace（本仓无独立启动器） |
| 验收 | `release-smoke` + `company-entry-smoke` | `pnpm verify` + `pnpm test` + `company-entry-smoke` |
| 不承诺 | 浏览器全交互、离线 | 跨 OS 构建、离线预构建、容器 |

维护者 dev **不是**“复制构建产物分发包”：构建仍按 checkout 产生；换机器按本节重建。启动入口始终是 named profile，不是本仓脚本。

## 一、fresh clone 一条龙（可直接执行）

[Note](../../notes/implemented/process/2026-12-11-first-run-sequence-lives-in-bootstrap.md)

```sh
git submodule update --init             # 拉下钉住 tag 的 vendor/dsh
corepack enable pnpm                    # 一次性：启用根 packageManager 声明的 pnpm
pnpm install                            # 安装根 workspace 并经 prepare 接好 .githooks/pre-push
pnpm bundle:init                        # 建 dev 公司盘 .dsh-company/；幂等把它收成自己的 git root（BUG-574）
pnpm run setup                          # 全量构建：vendor host/client/native/web + company-pack（须带 run，避免 pnpm 内建 setup 遮蔽）
tsx tools/dev/setup.ts --check        # 核对全部构建产物在场
pnpm verify && pnpm test && pnpm typecheck
```

> **dev 公司盘的 git 作用域**：`company-workspace/` 嵌在本仓 git root 下时，vendor 回合文件卡会把父仓库的并发改动算进本回合；`bundle:init` 幂等建 `company-workspace/.git` 并在盘内忽略 `.dsh-company/`，使回合只由 recorder 的逐写捕获供给（工具 = `tools/dev/workspace-git-root.ts --check`，判据 = BUG-574 卡内的 `## 已修判定`）。
>
> **前置边界**：仅跑 `pnpm verify`（跳过全量构建）时需先执行 `pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts`（门禁经 vendor 锚解析 `js-yaml`/`mdast`）；全量构建当前仅认证 macOS（Linux 缺口见下）。

启动隔离观察窗并做最小真挂载验收：

```sh
source tools/dev/env.sh
pnpm company --no-open                  # dev-only：构建 + npm pack + plugin add file: + exec dsh --profile company
tsx checks/lanes/preset.entry.ts      # preset 真挂载（零 broken + 逐个 session/create）
tsx checks/lanes/client-load.entry.ts # client 真页面加载（需先 pnpm dlx playwright install chromium）
```

> 改 `presets/**` 后需重启 `pnpm company`（默认 tarball 安装副本）；快速迭代可用 `pnpm company --link`（显式快速通道，不验打包面）。
> 改 `src/**` 必须重跑 `tsc -b` + `tsdown`（或重跑 `pnpm company`）并刷新浏览器（无 HMR）；仅查 `verify` 不会替你重建 `lib/`。

## 二、内部步骤与单步排障（`pnpm run setup` 失败时才手跑）

`pnpm run setup` 的构建图唯一真源为 [`tools/dev/setup.ts`](../../tools/dev/setup.ts)（`vendorTsc` 已内置 `--max-old-space-size=6144` 防默认 2GB 堆 OOM，且 `pack` 步自动写入 `lib/.build-fingerprint`）。某一步失败时按 `--step` 单独重跑定位，不在本文档手抄易漂移的第二份构建参数：

```sh
tsx tools/dev/setup.ts --step install        # 根与 vendor 双 lock 依赖收敛
tsx tools/dev/setup.ts --step types          # 委托 vendor `pnpm run typecheck`（Typert 先行 + Host/Client 编译检查）
tsx tools/dev/setup.ts --step vendor-runtime # 委托 vendor `pnpm run build:artifacts`（native + typert + host/client + web，含 DSH_CLIENT_TITLE="DSH 梦之队"）
tsx tools/dev/setup.ts --step native         # 委托 vendor `pnpm run build:native-system`（`--host-addon-only`）
tsx tools/dev/setup.ts --step web            # 委托 vendor `pnpm run build:web`（前端 dist，含 DSH_CLIENT_TITLE="DSH 梦之队"）
tsx tools/dev/setup.ts --step pack           # company-pack tsc -b + tsdown + client 构建指纹
```

> 决策理由（`setup.ts` 委托上游官方构建入口、React 单例 alias 与 `0.2.2` 底座对齐）：见 [DSH 0.2.2 Slice 1 Note](../../notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md)。

- **凭据与隔离**：`pnpm company` 与隔离车道通过 `pnpm_config_store_dir` / `pnpm_config_cache_dir` 将 store/cache 钉在仓库内（pnpm v11 不再读 `.npmrc`），不碰系统目录；日期通道（`time-context` + `tool-schedule`）已由公司角色 preset 各自声明，无需额外 schedule bundle。
- **真实安装形状验证**：归 `release-smoke`（干净 profile 执行 `plugin --profile company add file:<tgz>` → `dsh --profile company`）。

> **fresh clone 的可执行证明（范围诚实）**：CI `fresh-clone` 的 job 分工（`install-verify` /
> `setup-macos` / `install-channel`）与「证明了什么」唯一家 =
> [release.md §版本纪律](../contracts/release.md#版本纪律)，本页不复述；**干净 clone 上重放 `_dist`
> 发布不在 CI 内**。全量构建只有 macOS runner 的 CI 证据，Linux 缺口（vendor 双 lock、全 host 构建
> OOM、client aggregate 测试类型、musl-gcc）仍登记在
> [repo-hygiene Note](../../notes/archived/process/2026-10-25-repo-hygiene-contract.md)。

实证过的坑与解法：

- **pnpm 入口**：`/usr/local` 老 corepack shim 执行新 pnpm 会 VM 崩
  （ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING）——`corepack enable pnpm` 换 nvm 自带
  corepack 的 shim；根 `packageManager: pnpm@11.28.5` 与 vendor 逐字一致（`package-manager-parity` 门禁）。
- **编译器**：macOS 走 CommandLineTools（本机 xcode-select 已切换）。无垫片直连 CLT cc
  报 `errno.h not found` 时，`export SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX.sdk`
  兜底；不需要完整 Xcode。
- **workspace 形状**：glob 必须 `packages/*/*` 两层 + `vendor/*`（vendored cordis 全家）+
  `native/system*`（node-addon-system）；见 pnpm-workspace.yaml 注释。**不要把 vendor 根
  收成 workspace 项目**来补根 devDeps——它的 postinstall（lefthook）会改写 submodule 的
  git 内部状态。根 devDeps 用镜像声明，不纳 vendor 根。
- **根 devDeps**（tsx/tsdown/typescript/@types/node/@types/js-yaml/lightningcss/vitest）
  版本逐字镜像 vendor 根声明；vendor 换 tag 时随升级环 diff 对齐。
- **凭据**：`cp ~/.dsh/.credentials.yaml runtime/harness-home/ && chmod 600`（gitignored）。
- **web 观察窗三件事**：① client bundles（`tsdown --env.DSH_BUILD_FACE client`）——
  缺了报 `client bundles not found; run pnpm run build before launch`；② 前端 dist
  （`pnpm --filter @deepseek-ai/dsh-web-frontend run build`）——缺了首页 404 空页；
  ③ pack 装进 **company profile**（`pnpm company` 默认 pack + `plugin add file:`；`--link` 走符号
  链接快速通道，自动注入 `pnpm_config_store_dir` / `pnpm_config_cache_dir` 钉在 repo 内，`~/Library` 不被碰）。观察窗默认端口由 wrapper 交系统分配（`--port 0`）；日用 GUI **永不动**（其端口是环境状态，判据见 [multi-human-runbook](./multi-human-runbook.md)），要固定端口用
  `-- --port <n>`（端口是环境状态，从启动横幅读）。精选 6 高管选择器出现在 Hero 与设置页（统筹调度 / 专项直聊；全部 11 份 preset 清单 = `presets/`）。
- **bundle 叠加的重复行 id**：web-app 已 insert `agent-preset-registry`，pack 再 insert 同 id
  → `duplicate loader entry id` 硬拒。修法：对已存在的行用**替换**语法（`- id:`），只有真正
  新增的行才 insert（各预设独立住 `presets/<role>/agent.cordis.yml`，经 `dsh.bundle.patch` 数组并入）。
- **根 devDeps 的 workspace 链接**：insert 的行其包名必须同时是根
  `devDependencies`（`workspace:*`）——源码 CLI 下 TS 导入走 tsconfig paths 进 src，但插件清单的
  `require.resolve` 走 **Node 原生解析**，root 无链接就报
  `REQUEST_EXTENSION: DeepSeek request extension preparation failed`。
- **`!!js` 里的 `baseUrl` = profile 目录，不是包目录**（`app-boot` 将 `ctx.baseUrl` 设为 profile 配置目录）。
  因此 preset 里的 `customSkillDirs` 与 `cordis.patch.yml` 的 `cultivationRoot` 必须按 profile 目录写相对路径
  （如 `node_modules/dsh-company-pack/presets/<role>/skills/` 或 `../../company/methods/`）；写错路径会触发
  ENOENT 导致技能/方法层静默缺席。
- **preset 行的插件必须在 pack `peerDependencies` 里**（由 `checks/gates/preset-row-deps.ts` 强守）：
  preset 的 `agent.cordis.yml` 里 `name:` 写的裸插件（如 `@deepseek-ai/dsh-persona`、
  `dsh-skill-filesystem`）会**按安装域解析**——不在 pack `peerDependencies`（profile 安装）或根
  devDeps workspace 链接（源码域）里，行就解析不到 → **preset 被标记 broken → UI 给不出可用角色**
  （`agentPresets/list` 的 `broken` 字段与启动期 `presetHealth` 告警是唯一线索）。
- **一次性 profile 退出**：headless 用途优先用 shipped `headless`；自定义 profile 在 profile patch 把
  `hmr` row 设为 `disabled: true`（见 [run-ops.md §2](./run-ops.md#2-调试阶梯组合层--会话层不跳层)）。
- **品牌（皮肤入口）**：`DSH_CLIENT_TITLE` 是构建期环境变量，同时决定**浏览器标签页标题**
  （`apps/web/vite.config.ts`）与**应用内主标题**（`ui-layout/src/client/AppFrame.tsx:192`）——
  `tools/dev/setup.ts` 的 `vendor-runtime` 与 `web` 两步均注入该变量。侧栏品牌名走插槽
  `sidebar.brand.name`，由 pack 自己的 client 面接管。
- **上线前必跑 preset 冒烟**（两道防线）：
  1. **防线一（快，`pnpm test`）**：已知必填 config 字段必须随工具行给出（如
     `tool-fs-search.sampleOverCapGlobResults`、`tool-todo.allowParallelInProgress`）。
  2. **防线二（真，`tsx checks/lanes/preset.entry.ts`）**：boot 真 company profile（`pnpm company` 默认安装目标）→ `agentPresets/list`
     断言全部 preset（公司角色 + support）零 broken → **逐个 `session/create` 真挂一次**。
  **只有防线二能抓"preset 挂载失败"**：行 config 校验发生在挂载时，roster 扫描与 `--dump-config`
  都看不到，UI 还会吞掉错误（症状就是"新建会话点了没反应"）。

## 插拔速查

装法（按离源码远近）：

| 装法 | 命令 | 用途 |
|---|---|---|
| workspace 直跑 | `source tools/dev/env.sh && pnpm dsh --profile headless "…"` | 源码组合调试，改配置即刻生效（不验打包面） |
| patch overlay | `pnpm dsh --profile <p> --patch ./try-x.patch.yml` | 一次性实验某插件行，不落盘 |
| **公司 overlay（headless 动议）** | `pnpm dsh --profile headless --patch ./tools/dev/overlays/company.overlay.yml "…"` | 无 web-app 行的组合里补公司行（insert 语法） |
| profile 内持久（dev 默认，tarball） | `pnpm company`（包装器：构建 + `npm pack` + `sanitizePackage` + `plugin add file:<tgz>`；首启 stderr 透传见 [init-stderr Note](../../notes/implemented/bug-fix/2026-11-17-fresh-checkout-pointer-and-init-stderr.md)） | **日常开发**：与 `_dist` 发布包字节同形；store/cache 由 `pnpm_config_*` 钉在 repo 内 |
| profile 内持久（link 快速通道） | `pnpm company --link`（或 `pnpm dsh plugin --profile company add link:./packages/company-pack`） | 改 `presets/**` 即刻生效；**不验打包面**，只做快速迭代 |
| profile 内持久（真实形状） | `tsx tools/release/export-dist.ts && pnpm dsh plugin --profile <p> add file:./_dist/dsh-company-pack-<version>.tgz` | 验证清洗后的真实交付 tarball——归 `release-smoke`（勿直接装源目录，源 manifest 含 `workspace:*`） |
| 正式分发 | `pnpm dsh plugin --profile <p> add <npm-name>` | 用户视角；CI 测兼容矩阵 |

⚠ overlay 语法：`- id:` **只替换已有行**（not found 会警告丢弃）；**新增行必须
`- insert:` 子列表**（教义源自 shipped dsh-headless/dsh-web-app 的 cordis.patch.yml）。

拔法（从轻到重）：会话不挂 preset → patch 行 `disabled: true`（行还在，Loader 每次 mount
求值）→ 卸载（registrations are effects，无残留）。异常时先 `--dump-config` 对照实际组合
再下结论。
