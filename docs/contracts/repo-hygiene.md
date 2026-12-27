# repo hygiene：什么进 git，什么不进，以及跨环境规则

> **读法**：决定什么文件进 git、跨环境搬运或清理运行残留时读；可执行边界 = [.gitignore](../../.gitignore) + [.rgignore](../../.rgignore) + [.gitattributes](../../.gitattributes)。
> 一句话：**tracked = 可复现的配方；ignored = 机器本地的状态**。
> 启动配置（双 home 入口与启动 overlay）住 `tools/`、不在仓库顶层：取舍见 [run-surface](../../notes/implemented/process/2026-11-30-run-surface-into-tools.md)；仓根不留 Claude 兼容软链见 [retire-claude-symlinks](../../notes/implemented/simplification/2026-11-29-retire-claude-compat-symlinks.md)。

## 一、两棵树

| 树 | 住哪 | 进 git？ |
|---|---|---|
| 主仓树 | `packages/`、`docs/`、`notes/`、`_backlog/`、`checks/`、`tests/`、`probes/`、`tools/`（含启动配置 `dev/env.sh` 与 `dev/overlays/`）、`snapshots/`、根 manifest/lock、`vendor/dsh` submodule pin | **是**（仅该进的子集） |
| 运行树 | `runtime/`、`company-workspace/`、`.pi/`、`node_modules/`、`.pnpm-store/`、构建产物、导出 tgz | **否**（整树拒绝） |

## 二、必须进 git（fresh clone 的配方）

- 源码、presets、workspace 出厂骨架、配置、schema、迁移/回滚脚本。
- `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`tsconfig*`、`vitest.config.ts`、`.gitmodules`、submodule pin。
- tests、gates、probes、tools、可复跑的 smoke/探针入口，以及它们的小型合成 fixture。
- 当前合同文档、决策 Note、归档卡（它们是项目记忆，不是运行残留）。
- 启动配置（`tools/dev/env.sh`、overlay）与安装/发布合同。
- **判定**：换机 clone 后缺它无法安装、构建、验证或开发 ⇒ tracked。

## 三、不进 git（机器状态）

- 会话、凭据、storage、profiles、浏览器二进制/profile、日志、截图、审计落盘。
- 构建产物（`lib/`、`dist/`、`*.tsbuildinfo`）、覆盖率观察档（`coverage/`）、依赖树、pnpm store、缓存。
- 导出 tarball、备份、排练盘、外部工具任务态。
- OS/编辑器残渣（`.DS_Store`、`Thumbs.db`、`._*`、`*.swp`、`*.bak`、`*.orig`、`*.rej`、`.claude/settings.local.json`）。
- **判定**：可重建、本机独有或含真实数据/凭据 ⇒ 不 tracked。
- `runtime/` 与 `company-workspace/` 整树保持零 tracked 例外（`runtime/` 槽位与清扫策略见 [runtime.md](./runtime.md)）。

## 四、跨环境规则（不假定大家环境一致）

**支持与 CI 认证矩阵：GitHub CI 跑 Linux `ubuntu-latest`（5 条 workflow）；本地开发机验证 macOS；路径/POSIX 卫生由 `tracked-portability` 门禁守住；Windows 原生不支持，用 WSL2。**

1. **行尾**：文本一律 LF（`.gitattributes` 的 `* text=auto eol=lf`）；禁止提交 CRLF；二进制按后缀标记。
2. **路径**：活动 tracked 文件不写绝对 home 路径（macOS 的 Users 段、Linux 的 home 段、Windows 盘符）；
   用仓库相对路径、`repositoryRoot`、`$HOME`、`$DSH_HOME` 或显式环境变量。历史归档与合成 fixture 例外（见 §五）。
3. **大小写**：tracked 路径不得出现仅大小写不同的兄弟；macOS 默认大小写不敏感，这类冲突在 Linux 才炸。
4. **Shell**：tracked 脚本用 POSIX sh 或 Node API；禁止 macOS 专属旗标（`sed -i ''`、`stat -f`、`date -j`、
   `xargs -r`、`grep -P`、`realpath`、`open -a`、`pbcopy`/`pbpaste`、钥匙串命令）。跨平台逻辑优先 `node:fs`/`node:path`。
5. **机器身份**：活动文档不写用户名/主机名/内网 IP/端口或本机路径，示例用 `$PWD`/`<repo>`/`$HOME`。
6. **凭据**：只从 `$HOME/.credentials.yaml` 读；环境变量缺失不等于没配（`pnpm orient` 自检）；永不提交。
7. **换行/Unicode**：不假设文件名 NFC/NFD 一致；路径比较用 Node 的规范化/`fs` API，不靠 shell glob 猜。
8. **CI**：`fresh-clone` 与 `ci` 在 `ubuntu-latest` 跑全链（本地 macOS 验宿主）；红了先查“是不是只在我机器上成立”。

## 五、例外（允许，但需要 owner）

- **历史归档**：`notes/archived/`、`_backlog/_archive/` 里可以出现当时的机器路径/会话 id——它们是时间点记录，
  不是当前环境要求；**新写活动文档不得照抄**。
- **合成 fixture**：`snapshots/` 与 `tests/` 的合成会话可以含 authoring-time 占位路径，
  它们只用于回放/断言，不参与构建；真实部署证据仍不得进产品仓。
- 例外不是“默认放行”：新例外必须在 `.gitignore` 有明确 `!` 规则（不得加回 `runtime/` 白名单），
  并在 `tracked-portability` 门禁的 allowlist 里写理由。

## 六、新增文件/目录 checklist

1. 问：fresh clone 缺它还能开发吗？能 ⇒ ignored；不能 ⇒ 进主仓树。
2. 进主仓树 ⇒ 检查 LF、相对路径、无用户名/主机名、无凭据、大小写唯一。
3. 运行残留 ⇒ 落入 `runtime/` 既有槽位（[runtime.md](./runtime.md)），整树忽略不加 tracked 例外。
4. 大件（>2MB）⇒ 先问该不该在产品仓；多数应去私有归档/生成物。
5. 跑 `pnpm verify` 与行为 `pnpm test`；跨环境卫生由 `tracked-portability` 与 `fresh-clone` 兜底。

## 七、执行面

- 边界：`.gitignore`（`runtime/`/`company-workspace/` 整树忽略）、`.rgignore`（屏蔽 `/notes/archived/` 与 `/_backlog/_archive/`）、`.gitattributes`（LF/二进制）、`_backlog/_archive/` 三层代谢（L0 热窗 / L1 `ledger`+`escape-stats` / L2 `backlog:history`）。
- 门禁：`gitignore-shape`、`tracked-secrets`、`tracked-portability`、`backlog-liveness`。
- CI：[fresh-clone](../../.github/workflows/fresh-clone.yml)（`ubuntu-latest`）。
- 决策 Note：[CI Linux/本地 macOS](../../notes/implemented/process/2026-12-26-github-ci-linux-local-macos-split.md) · [repo-closed](../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)
  · [缓存/flake](../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md) · [归档代谢](../../notes/implemented/process/2026-12-13-backlog-archive-metabolism.md) · [gap 收口](../../notes/implemented/process/2026-12-27-gap-closure-ast-guards-and-state-machines.md)。
