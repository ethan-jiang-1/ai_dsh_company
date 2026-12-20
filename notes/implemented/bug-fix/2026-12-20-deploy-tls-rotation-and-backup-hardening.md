# Agent Note: S4 席位轮换吊销、Caddy Cookie/HSTS、容器全量构建与备份恢复原子性加固

Status: implemented

> Owns: `tools/deploy/rotate-seat-tokens.ts`
> Pin: `tests/tools/deploy-assets.spec.ts`
> Supersedes: 无

> （2026-12-20）

## 问题

2026-12-20 部署与运维审计暴露四类相互独立的阻断与数据安全缺陷：

1. **BUG-806（轮换与吊销失配）**：`hub-entry.ts` 按 BUG-764 跳过已注册席位，仓库却没有调 Hub `POST /seats` 的轮换入口，导致按文档改 `.env` 重启后旧 token 仍 200、合法节点反被 401；且 DSH 30 天浏览器会话 HMAC 密钥（`client-connection/browser-session`）未随 `COMPANY_NODE_TOKEN` 轮换。
2. **BUG-814（公网 Cookie 明文泄露）**：S4-Cloud 后端走内网明文 HTTP，DSH 不带 `; Secure`，而 `Caddyfile` 既无 `header_down Set-Cookie` 补写，也无 `Strict-Transport-Security`。
3. **BUG-815（干净镜像构建必败）**：`tools/deploy/Dockerfile` 只编译了 native addon，从未运行 `vendor/dsh` `build:artifacts`；`.dockerignore` 也未排除宿主机遗留的 `lib/` 与 `apps/web/dist/`。
4. **BUG-830（恢复丢数、备份权限过宽与 `dev:team` 重启故障）**：`restore-local.sh` 在校验归档前清空 13 卷且失败仍拉起空栈；`backup-local.sh` 在容器内以 root 写出 `0644` 文件；`hub-backup.ts` 读写打开 WAL 库、无超时/原子写/`0600`；`tools/dev/team.ts` `--restart` 不先判 PID 存活、随机生成 `companyId` 孤立旧 Hub 数据、硬编码 `seatEpoch: 1` 且日志未脱敏 `?token=` URL。

## 决定

- **显式轮换与吊销 CLI（BUG-806）**：新增无副作用共享库 `tools/lib/dev/rotate-seats.ts` 与 CLI `tools/deploy/rotate-seat-tokens.ts`（默认 dry-run，`--apply` 才调 Hub `POST /seats` 省略 `seatEpoch` 原子递增并按 `0600` 原子更新 `.env`；部分失败时立即写回已完成席位；支持 `--revoke-browser` 与容器侧 `--revoke-browser-only` 仅删除 `records['client-connection/browser-session']` 并保留其余字段）。根 `package.json` 显式声明 `yaml` 消除宿主机上级 `node_modules` 泄漏；`hub-entry.ts` 仅从无 `yaml` 依赖的 `tools/lib/dev/team.ts` 引入 `mismatchedHubBootstrapRoles` 做漂移告警并保留不回滚语义；S4-cloud 文档改为挂载目录 `/env`（避免单文件 bind-mount 在原子 `rename` 时触发 `EBUSY`）。
- **Caddy Go RE2 安全补写 `; Secure` 与 HSTS（BUG-814）**：`tools/deploy/cloud/Caddyfile` 的 `dsh_node` 片段下发 `Strict-Transport-Security "max-age=31536000; includeSubDomains"`，并用两步 RE2 `header_down Set-Cookie` 先移除既有 `; Secure` 再末尾追加 `; Secure` 实现幂等（不使用 RE2 不支持的负向前瞻）。
- **干净构建与产物隔离（BUG-815）**：`.dockerignore` 排除 `vendor/dsh` 与 `packages/company-pack` 下 gitignored 构建产物及 `.tsbuildinfo`；`Dockerfile` 改为 `tools/dev/setup.ts --step vendor-runtime`（无 `.git` 时自动注入 `tools/lib/core/pin.ts` 的 `expectedSha` 作为 `DSH_CLIENT_COMMIT_HASH`）接 `tools/dev/setup.ts --step pack && --check`；`tools/lib/release/vendor-artifacts.ts` 递归检查 `bin/` 以兼容 Linux `bin/glibc/system.node`。已在本机 Docker Desktop 实跑干净镜像构建、容器内 `setup.ts --check` 与临时席位容器 Web UI 首屏实测通过并归档 BUG-815。
- **备份/恢复原子性与 `dev:team` 重启加固（BUG-830）**：
  - `restore-local.sh` 停栈前先在宿主机 `tar -tzf` 校验完整性、绝对路径、路径穿越、顶层卷白名单与全部 13 卷齐全（拒绝含 `:` 归档路径）；容器内用 `bash -euo pipefail -c` 先解压至 `mktemp -d` 临时区校验全部 13 卷均为非软链目录后再清空并按 tar 管道切换；失败时故意保持停栈且不执行 `up -d`。
  - `backup-local.sh` 取消 `/backup` 挂载，容器 `tar czf -` 流式写回宿主机 `0600` 临时文件，校验非空且 `tar -tzf` 通过后原子 `mv -f`，异常时 `cleanup()` 删除临时文件并重启栈。
  - `hub-backup.ts` 以 `{ readOnly: true, timeout: 5000 }` 打开源库，预建 `0600` 同目录临时文件并执行 `backup()` 后原子 `renameSync`，失败清理临时文件与 `-wal`/`-shm`/`-journal`。
  - `tools/lib/dev/team.ts` 抽出 `decidePreviousTeamAction`（先判存活再判归属，坏 JSON 明确报错）与 `resolveHubCompanyId`（依次读 `hub.sqlite` / `team.json` / 生成器）；`tools/dev/team.ts` 接入二者、按行缓冲 `redactTokenUrls`、`EPERM` 存活判定、`0o700` 日志目录/`0o600` 日志文件，并去掉 `hubStore.registerSeat` 的硬编码 `seatEpoch: 1`。

## 备选方案

- **让 `hub-entry.ts` 启动时按 env 强制覆写 SQLite token**：会重新引入 BUG-764（回滚已轮换的 `seatEpoch`），否。
- **在 Caddyfile 里用负向前瞻 `(?!...)` 写单条 `Set-Cookie` 正则**：Go RE2 引擎直接拒绝编译，否。
- **让 `restore-local.sh` 失败后仍 `up -d` 恢复服务**：会启动空 Hub 生成全新 `hub.sqlite` 造成二次覆盖，否。
- **把 `backup-local.sh` 留在容器 bind mount 里再 `chown`**：在 Linux 不同 UID/rootless Docker 下仍存在权限竞态窗口，stdout 流式由宿主机进程直接创建 `0600` 更简单彻底，否。

## 后果

- 买到：席位 token 与 30 天浏览器 Cookie 可安全轮换/吊销且不回滚 `seatEpoch`；S4-Cloud 代理补齐 HSTS 与 `; Secure`；Dockerfile 与 `.dockerignore` 不再依赖宿主机残留；坏备份不再破坏 13 个卷；备份文件全程 `0600`；`dev:team --restart` 保留历史 Hub 数据并脱敏日志。
- 付出：轮换浏览器会话需额外执行容器侧 `--revoke-browser-only` 并重建席位容器；`restore-local.sh` 在容器侧异常时会保持停栈等待人工排查。

## 验证

- [deploy-assets.spec.ts](../../../tests/tools/deploy-assets.spec.ts)：覆盖 BUG-806 真实 Hub `POST /seats` 轮换、`updateEnvFileTokens`、`mismatchedHubBootstrapRoles`、`revokeBrowserSessionSecret`、BUG-814 Caddyfile HSTS/RE2 幂等重写，以及 Dockerfile/`.dockerignore` 构建步骤顺序与 `vendor/dsh/package.json` 脚本接线。
- [hub-backup.spec.ts](../../../tests/tools/hub-backup.spec.ts)：覆盖在线 WAL 写入期间快照可读、`0600` 权限、无残留临时文件及坏源库零遗留。
- [team.spec.ts](../../../tests/tools/team.spec.ts)：覆盖 `decidePreviousTeamAction`、`resolveHubCompanyId`、`redactTokenUrls` 与 `tools/dev/team.ts` 接线。
- [deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)：用 PATH 假 `docker` 桩覆盖 `restore-local.sh` 预校验与失败不拉空栈、`backup-local.sh` stdout 流 `0600` 与清理，以及 `rotate-seat-tokens.ts` `--help` / dry-run / `--revoke-browser-only`。
- 真容器与 Caddy 验证：`docker build -f tools/deploy/Dockerfile -t dsh-company-s4:bug815-check .`（核验 `vendor/dsh` `build:artifacts`、`setup.ts --step pack` 与 `--check` 及镜像内 `apps/web/dist/index.html`、`system.node`）、临时 `hub`/`ceo` 容器首屏启动冒烟（认证跳转后返回 Web UI `text/html`）与 `caddy:2.10` `caddy validate` / `caddy adapt`（核验 6 条路由 HSTS 与两步 RE2 `Set-Cookie` 替换；具体输出见对应缺陷卡与 commit）。
- 门禁与索引：`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test:checks`、`pnpm verify`、`pnpm notes:audit --strict`、`pnpm test`（全量结果见提交与收尾回执）。
