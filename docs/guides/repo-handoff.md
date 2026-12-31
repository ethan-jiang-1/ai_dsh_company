# 源码 handoff：接手本仓库（维护者）

> 什么时候读：新维护者第一次 clone，或收件人误把本仓库当安装包时。
> 边界：本仓库是**维护者源码 handoff**，不随仓库分发可安装 tarball；收件人的两件套 =
> `_dist/dsh-company-pack-<version>.tgz` + `安装手册.md`，由 `pnpm release --prepare` 生成。
> 唯一入口：环境 = [bootstrap](./bootstrap.md)；发布 = [release-runbook](./release-runbook.md)；
> 本页只回答「先读什么、先跑什么、不要读什么」。

## 0 先选路径

| 你拿到的是 | 先做 |
|---|---|
| 本仓库（源码） | 下面第 1 节；需要构建，首次分钟级 |
| 一个 `.tgz` + 安装手册 | 读安装手册；不要从源码 build，也不要 `npm pack` 本仓库 |
| 只有 `_dist/安装手册.md`（clone 里常见） | 手册是收件人文档；tarball 被 gitignore，源码维护者按第 1 节重建 |

## 1 clean clone 首跑

首跑命令序列**只在** [bootstrap §一](./bootstrap.md#一fresh-clone-一条龙可直接执行) 维护（唯一权威，本页不复述，避免两份写法漂移）。

- `lib/`、`_dist/*.tgz`、`runtime/` 都是 gitignored：clean clone 没有它们，`npm pack` 会被
  `prepack-check` 拒绝空包。
- 链接/裸路径门禁是 **repo-closed**（[Note](../../notes/implemented/process/2026-11-25-handoff-repo-closed-gates.md)）：只认仓内可追踪目标，不依赖本机相邻目录（外部研究写代码跨度或 URL）。
- 验收：`tsx tools/dev/setup.ts --check` → `pnpm verify`（0 FAIL）→ `pnpm test`（0 fail）→ `pnpm typecheck` → `pnpm lint` → `pnpm test:checks` → `pnpm dup`；绿点 = 本 commit 的 CI run 或本地输出；旧 `_dist` 只证上次发布，不顶替本次。

## 2 第一次真挂载 / 首屏

```sh
source tools/dev/env.sh
pnpm company --no-open           # 缺 company profile 时用 web 模板初始化；构建 + file: 安装 + exec
tsx checks/lanes/preset.entry.ts
pnpm dlx playwright install chromium   # 只有 client-load 需要；pnpm run setup 不装浏览器
tsx checks/lanes/client-load.entry.ts
```

- `pnpm company` 的默认 home = `runtime/harness-home`，workspace = `company-workspace`；不要用日用 `~/.dsh`。
- 真挂载看全部 preset 零 broken + 逐个 `session/create`；首屏看无 `Failed to load plugins` + 品牌槽在场。
- 卸载检查：`dsh plugin --profile company remove dsh-company-pack`；`.dsh-company/` 默认留下。

## 3 发布点态

```sh
pnpm release --check --allow-pre-publish-index   # staged 哨兵在场时的预检
# 提交后，若要 READY 钉在交接 commit：
pnpm release --stamp
pnpm release --check --allow-pre-publish-index
```

- `release --check` 是点态：只对 `--stamp` 的 tree 成立；同树 commit / docs-only 仍放行，之后改内容的提交变红是设计（[release.md](../contracts/release.md) §版本纪律）。
- 若包源码领先 `_dist`（比对 `_dist/release-manifest.json` 的 gitSha）：`release --check` 红是 release-gated；先 `--bump patch` + `--prepare/--verify` 再谈 READY。
- `market-index.staged.json` 是未发布哨兵，不是失败；不要为了变绿删它。

## 4 先读 / 不要读

- **start set**：本页 → [README](../../README.md) → [AGENTS](../../AGENTS.md) → [bootstrap](./bootstrap.md) → [tests/README](../../tests/README.md)。
- **查 ADR**：读域合同挂链 + `pnpm notes:for <path>` + 扫 `notes/rejected/`（`.rgignore` 屏蔽 `archived/`）；`notes/` 与 `_backlog/` 不是任务源，任务源 = 用户点名或已批 RFC。
- `_dist/安装手册.md` 是生成物；`market-index.staged.json` 是发布哨兵；
  `checks/INDEX.generated.md`、`tests/CENSUS.generated.md`、`tests/BUG-COVERAGE.generated.md` 与 `docs/reference/package-catalog.generated.md` 是生成库存，不要手改。
- `vendor/` 只读；`lib/` 是构建产物；不要用 `npm pack` 代替 `pnpm release --prepare`。

## 5 卡点

- 构建慢/缺原生：按 [bootstrap](./bootstrap.md) 的单步排障；Linux CI 全量构建与口径见 [release.md](../contracts/release.md)。
- 浏览器缺失：`pnpm dlx playwright install chromium`；`pnpm run setup` 不下载浏览器。
- 发布红：先看 `_dist/release-manifest.json` 的 `gitSha` 与
  [release-runbook](./release-runbook.md) §3，别先删 staged。
