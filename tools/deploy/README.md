# S4-local · 本机 Docker 栈（六席独立容器 + Hub）

> 这是 **S4-local**：本机 Docker 验证壳。**不是** S4-cloud 认证——真实主机、域名 TLS、异地浏览器、
> 合盖过夜、换机接管、旧设备吊销在 `cloud/` 单独准备，缺主机时仍 blocked。

## 它起什么

- 1 个 Hub 容器：`company-s4-hub`（`node:sqlite`，唯一持 DB）
- 6 个独立角色容器，一角一节点：`company-s4-ceo`、`company-s4-cfo`、`company-s4-cmo`、
  `company-s4-vp-eng`、`company-s4-vp-sales`、`company-s4-coo`
- 每个角色自己的 `DSH_HOME`、owner 公司盘、duty 盘、Hub token；没有共享 owner 盘。
- 私有 Docker 网络 `company-s4-net`；本地只把各 UI 映射到 `127.0.0.1`。

| 角色 | 容器名 | 本机 URL 端口 | 数据卷 |
|---|---|---|---|
| Hub | `company-s4-hub` | 3180 | `company-s4-hub-data` |
| CEO | `company-s4-ceo` | 3181 | `company-s4-ceo-home` / `company-s4-ceo-workspace` |
| CFO | `company-s4-cfo` | 3182 | `company-s4-cfo-home` / `company-s4-cfo-workspace` |
| CMO | `company-s4-cmo` | 3183 | `company-s4-cmo-home` / `company-s4-cmo-workspace` |
| VP-Eng | `company-s4-vp-eng` | 3184 | `company-s4-vp-eng-home` / `company-s4-vp-eng-workspace` |
| VP-Sales | `company-s4-vp-sales` | 3185 | `company-s4-vp-sales-home` / `company-s4-vp-sales-workspace` |
| COO | `company-s4-coo` | 3186 | `company-s4-coo-home` / `company-s4-coo-workspace` |

## 快捷启停与席位 URL（推荐：`tools/deploy/stack.ts`）

```sh
# 1) 首次生成 gitignored env（随机 seat token + 从 dev credentials 读 API key，不打印）
pnpm exec tsx tools/deploy/prepare-env.ts

# 2) 启动全部 6 席 + Hub（或按需只起核心 3 席 core=ceo,cfo,cmo / 指定子集 ceo,cfo）
pnpm exec tsx tools/deploy/stack.ts up --build
pnpm exec tsx tools/deploy/stack.ts up --seats core
pnpm exec tsx tools/deploy/stack.ts up --seats ceo,cfo

# 3) 汇总运行中席位最新的 dsh web URL（默认脱敏 token；--show-token 打印可直接打开的链接，不落盘）
pnpm exec tsx tools/deploy/stack.ts urls
pnpm exec tsx tools/deploy/stack.ts urls --show-token

# 4) 查看状态 / 停止（保留全部 13 个命名数据卷；传 --dry-run 可先预览 compose 命令）
pnpm exec tsx tools/deploy/stack.ts status
pnpm exec tsx tools/deploy/stack.ts down
```

如需直接调原生 `docker compose`（与上面等价）：

```sh
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml up -d --build
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml ps
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml logs ceo | grep 'dsh web:'
```

`ceo` 可换成 `cfo` / `cmo` / `vp-eng` / `vp-sales` / `coo`。打开后先看「梦之队总部」→「高管班子」：
本角色是「我的席位 · 本节点」，其余五席是「其他席位 · 独立节点」；不在席位表的角色显示
「不在名册」，不是「本节点」。

清全部本地席位卷（破坏性）：

```sh
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml down -v
```

## 备份 / 恢复（离线，短暂停栈）

```sh
# 备份：停七容器 → 打包全部 13 个命名卷 → 重启；默认写 runtime/deploy/backups/
bash tools/deploy/backup-local.sh

# 恢复（破坏性；必须显式 --yes）
bash tools/deploy/restore-local.sh runtime/deploy/backups/s4-local-<stamp>.tgz --yes
```

- 备份文件 0600（经容器 stdout 流式写回宿主临时文件并校验后原子改名，含节点 home 里的 token / API key）；与 `runtime/deploy/s4-local.env` 同保护等级。支持 `S4_VOLUME_PREFIX`（默认 `company-s4`）与 `S4_COMPOSE_PROJECT` 参数化，供隔离模拟演练直接复用生产脚本（见 [隔离运维演练 Note](../../notes/implemented/process/2026-12-26-isolated-ops-drill-and-prefixed-backup.md)）。
- 恢复是**整卷替换**：先在宿主机 `tar -tzf` 预校验归档完整性、路径安全性与 `${S4_VOLUME_PREFIX:-company-s4}-*` 13 卷白名单（含 `hub-data/`；项目名与卷前缀须成对一致），停栈后先解包到容器临时目录校验无误，再清空 13 卷并切换（失败时故意保持停栈，避免拉起空 `hub.sqlite`）。必须用备份当时同一份 `s4-local.env`。
- 备份期间七容器短暂停止；不要在备份进行中手动 `docker compose start`。

## 轮换席位 token / 吊销旧设备

```sh
# 1) 预览（dry-run，不调 Hub、不改文件）
pnpm exec tsx tools/deploy/rotate-seat-tokens.ts --env runtime/deploy/s4-local.env --roles cfo

# 2) 实跑轮换：调 Hub POST /seats 递增 seatEpoch，原子更新 .env（0600），再按提示重建席位容器
pnpm exec tsx tools/deploy/rotate-seat-tokens.ts --env runtime/deploy/s4-local.env --roles cfo --revoke-browser --apply
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml exec cfo \
  node tools/deploy/rotate-seat-tokens.ts --revoke-browser-only --node-home /data/home --apply
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml up -d --force-recreate cfo
```

- `hub-entry.ts` 启动不回滚已有席位（BUG-764）；若 `.env` 与 Hub SQLite 不一致会打印漂移告警，必须走 `rotate-seat-tokens.ts`。
- 仅修改 `.env` 不会吊销 DSH 30 天浏览器 Cookie；需配合 `--revoke-browser` / `--revoke-browser-only` 删除 `$DSH_HOME/.credentials.yaml` 下的 `client-connection/browser-session` 记录并重建容器。

## 分档验收（日常免起 Docker）

```sh
# Tier 1（~2s）：只校验 base/cloud compose 配置与 Caddyfile validate/adapt，不构建业务镜像
pnpm exec tsx tools/deploy/verify-docker.ts --quick

# Tier 2（增量，命中 vendor 缓存时 ~50s）：Tier 1 + 镜像构建 + 容器产物与 verify-sandbox.ts 探活 + 临时 Hub/CEO Web UI 首屏冒烟
pnpm exec tsx tools/deploy/verify-docker.ts

# Tier 2 冷构建（Dockerfile / .dockerignore / 升 vendor pin / 周频 Linux CI）
pnpm exec tsx tools/deploy/verify-docker.ts --no-cache
```

- `verify-docker.ts` 不进 `pnpm test` 与 `pre-push`（命中容器面时 `pre-push` 只打印非阻塞提醒）；每次运行自动清理临时网络、容器与默认临时标签。
- **重型多容器隔离与真模型跨容器协作模拟**（证明每席独立卷、私有金丝雀隔离、Hub 同步/CAS/通知、容器沙箱及 `--live-llm` 真模型跨容器委派）统一收口在 [`tools/sim/deploy/`](../sim/deploy/README.md)（`pnpm deploy:sim`），同样与日常 CI / `pre-push` 解耦；**对外证明模拟结果成立时必走 [P-E-V 盲验纪律](../../.agents/skills/pev-verification/SKILL.md)**（`--nonce` + `--manifest` + 三代理零重叠盲验，严禁自跑自签）。
- 业务/多席位协作/脚本错误分支优先走 `pnpm test`、`pnpm dev:team --with-hub` 与 `pnpm test:checks`（[deploy-scripts.test.ts](../../tests/checks/deploy-scripts.test.ts)），分层政策见 [docs/testing.md](../../docs/testing.md)。

## 环境与边界

- `runtime/deploy/s4-local.env` 是唯一 token/API key 文件（0600、gitignored）；`prepare-env.ts` 仅用于首次生成，只写不打印。
- `compose.yaml` **不写 TLS**，默认 `restart: "no"`（避免打开 Docker Desktop 时本地历史容器自动抢占端口与内存；云端 `cloud/compose.tls.yaml` 才设 `restart: unless-stopped`），节点 `--host` 取容器 NIC IP，`--public-url`/`--trusted-host` 由 compose
  env 传入；节点入口拒绝 `0.0.0.0`。
- 公司脉搏默认关；需要 Hub 元数据面时在 env 设 `DSH_HUB_PULSE_SEATS=ceo,cfo`（只返回白名单席位，
  不含正文）；不设则 `GET /pulse` 404。
- `Dockerfile` 采用两阶段瘦身构建（`node:24.23.0-bookworm` `builder` → `node:24.23.0-bookworm-slim` `runtime`，详见 [瘦身与模拟专区 Note](../../notes/implemented/architecture/2026-12-26-lean-docker-runtime-and-sim-zone.md) 与 [`tools/sim/deploy/README.md`](../sim/deploy/README.md)）：
  `builder` 按变更频率分层并用 BuildKit pnpm cache mount 编译 `vendor-runtime`、`landlock-run`/`system.node` 与 `packages/company-pack`，通过上游 `dsh-python-runtime-closure` 导出单份生产闭包并物化外部工作区软链；
  `runtime` 仅保留 `bubblewrap`、`ca-certificates`、`/app/dsh` 生产闭包、最小运维依赖（仅 `yaml`，零 `tsx`/`esbuild`）、`packages/company-pack`（软链共享 `/app/dsh/node_modules`）与 `tools/`；`compose.yaml` 全服务启用 `init: true`，Hub 直跑 Node 24 原生 TS，席位经 `node-launch.sh` 一次性 bootstrap 后 `exec` 编译态 `bin.js`。
  不复制 `node_modules` / `runtime` / `.git` 或宿主机已构建产物（见根 `.dockerignore`）。
- 镜像名 `dsh-company-s4:local`；容器名固定为 `company-s4-*`，**看名字就知道是谁**。
- 若 `docker pull` 报 `docker-credential-desktop` 缺失：本机可用空临时 config + Docker Desktop socket：
  `DOCKER_CONFIG=/tmp/docker-empty-config DOCKER_HOST=unix://$HOME/.docker/run/docker.sock docker compose ...`
  （只影响这条命令的凭据查找，不改 Docker Desktop 配置）。
- S4-cloud 的每节点独立子域名 + Caddy TLS 在 `cloud/`，不要在本地 compose 里写死域名或证书。
