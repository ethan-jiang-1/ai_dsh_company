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

## 手动启动（四步）

```sh
# 1) 生成 gitignored env：随机 seat token；从 dev credentials 读 API key（不打印）
pnpm exec tsx tools/deploy/prepare-env.ts

# 2) 构建 + 起 7 个容器
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml up -d --build

# 3) 看名字 / 状态 / 端口（应为 hub + 六席）
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml ps

# 4) 拿每个节点的带 token URL（分别打开新标签页）
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml logs ceo | grep 'dsh web:'
```

`ceo` 可换成 `cfo` / `cmo` / `vp-eng` / `vp-sales` / `coo`。打开后先看「梦之队总部」→「高管班子」：
本角色是「我的席位 · 本节点」，其余五席是「其他席位 · 独立节点」；不在席位表的角色显示
「不在名册」，不是「本节点」。

停止 / 清数据：

```sh
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml down
# 仅当确实要清空全部本地席位卷时：
docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml down -v
```

## 备份 / 恢复（离线，短暂停栈）

```sh
# 备份：停七容器 → 打包全部 13 个命名卷 → 重启；默认写 runtime/deploy/backups/
bash tools/deploy/backup-local.sh

# 恢复（破坏性；必须显式 --yes）
bash tools/deploy/restore-local.sh runtime/deploy/backups/s4-local-<stamp>.tgz --yes
```

- 备份文件 0600，含节点 home 里的 token / API key；与 `runtime/deploy/s4-local.env` 同保护等级。
- 恢复是**整卷替换**：先清空 13 个卷，再解包备份，所以备份后新增的文件会被删掉。必须用备份当时
  同一份 `s4-local.env`；若轮换过 token，恢复后重跑 `prepare-env.ts` 并重启栈。
- 备份期间七容器短暂停止；不要在备份进行中手动 `docker compose start`。

## 环境与边界

- `runtime/deploy/s4-local.env` 是唯一 token/API key 文件（0600、gitignored）；`prepare-env.ts` 只写不打印。
- `compose.yaml` **不写 TLS**，节点 `--host` 取容器 NIC IP，`--public-url`/`--trusted-host` 由 compose
  env 传入；节点入口拒绝 `0.0.0.0`。
- 公司脉搏默认关；需要 Hub 元数据面时在 env 设 `DSH_HUB_PULSE_SEATS=ceo,cfo`（只返回白名单席位，
  不含正文）；不设则 `GET /pulse` 404。
- `Dockerfile` 在镜像内做 root + vendor 两套 `pnpm install`，再构建 `company-pack`；不复制
  `node_modules` / `runtime` / `.git`（见根 `.dockerignore`）。
- 镜像名 `dsh-company-s4:local`；容器名固定为 `company-s4-*`，**看名字就知道是谁**。
- 若 `docker pull` 报 `docker-credential-desktop` 缺失：本机可用空临时 config + Docker Desktop socket：
  `DOCKER_CONFIG=/tmp/docker-empty-config DOCKER_HOST=unix://$HOME/.docker/run/docker.sock docker compose ...`
  （只影响这条命令的凭据查找，不改 Docker Desktop 配置）。
- S4-cloud 的每节点独立子域名 + Caddy TLS 在 `cloud/`，不要在本地 compose 里写死域名或证书。
