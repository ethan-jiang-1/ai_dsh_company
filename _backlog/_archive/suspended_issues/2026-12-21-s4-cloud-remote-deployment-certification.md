---
status: 叫停
opened: 2026-12-21
---

# 推敲：S4-cloud 远端上云真实主机部署与跨设备硬认证

> 立卡：2026-12-21 ｜ 状态：叫停 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：pending — 2026-12-26 用户明确叫停：本地维持 S4-local（`tools/deploy/compose.yaml` 六席独立 Node 容器），暂不做本地 Caddy 自签 TLS 或局域网/Tailscale 过渡暴露壳；S4-cloud 上云与 4 项跨设备硬认证整体挂起并登记于 [_backlog/triggers.md](../../triggers.md)，待真正要上线时由用户明确新决定迁回 `issues/` 重启（对应 RFC：[2026-12-18-remote-multi-role-collaboration.md](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md)）
>
> **来源与切分**：2026-12-21 由用户显式批准（选项 B）从 [Part 2 本地收口卡](../settled_issues/2026-12-19-remote-multi-role-collaboration-stage2.md) 拆出；Part 1 本地 Demo 见 [2026-12-17-remote-multi-role-collaboration.md](../settled_issues/2026-12-17-remote-multi-role-collaboration.md)。
> **下一步**：无（已挂起于 `suspended_issues/` 永久豁免池；真正准备上线且下方 **5 项外部输入** 到齐时，由用户明确重启再迁回 `_backlog/issues/` 执行真机部署与 4 项跨设备硬认证）。到齐前**不执行、不宣称** S4-cloud 通过，也不用本机 Docker 或未认证模板冒充通过。

## 2026-12-26 暂停决定与本地 Docker 留痕

1. **明确暂不做两套本地过渡暴露壳**：
   - 不额外建设「纯本机 Docker + Caddy `tls internal` 自签 CA + 本地假子域名」模拟层；
   - 不额外建设「本机 Docker + 局域网 / Tailscale 暴露」模拟层。
   - **理由**：多服务开发机上自签根证书信任、`/etc/hosts` 或 `nip.io` 解析与暴露端口全属本机模拟自身摩擦，到真实云主机（真实 DNS + ACME）反而作废，且本机模拟仍不能替代 S4-cloud 签收。
2. **本地多角色 Docker 落地基线（维持现状）**：
   - 保持 S4-local（[tools/deploy/compose.yaml](../../../tools/deploy/compose.yaml)）：一镜像（`node:24.23.0-bookworm` + `bubblewrap`/`musl-tools`）、七容器（1 Hub `hub-entry.ts` + 6 角色独立 Node 进程 `node-entry.ts`，各独占 `/data/home` 与 `/data/workspace` 共 13 个命名卷）、私有桥接网 `company-s4-net`、`127.0.0.1:3180–3186`、备份/恢复与 `rotate-seat-tokens.ts` 轮换吊销工具及 `verify-docker.ts` 分档验证。
3. **测试与 CI 边界确认**：
   - 挂起不阻塞日常业务开发与测试（`pnpm test` / `pnpm verify` / `pre-push` / `ci.yml` 均不起 Docker）；
   - `.github/workflows/docker-smoke.yml` 保持窄路径 + 每周一定时兜底，平时改业务源码不触发，每周验证 Linux 镜像与 `Caddyfile` 模板未腐烂。
4. **挂起期间未实跑项（重启上线时必补）**：
   - 真实 HTTPS 反代流量下的 `Set-Cookie: ...; Secure` 补写与 SSE/WS 长连接实测；
   - DSH 原生 `device-hub` + `remote-connection` 二维码/配对/退登 spike；
   - 真实异地 4 项硬认证（异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销）。
5. **Docker 后续可选打磨备忘（不阻塞当前，上线前可按需挑做）**：
   - 单阶段源码镜像多阶段瘦身（当前约 6.13 GB）；
   - 多席位带 token URL 快捷打印 / 按需仅起 2–3 席说明；
   - 面向安装者的主 README / 安装手册入口。

## 当前情况

- **本地与模板侧已就绪**（不是云端认证）：
  - `tools/deploy/cloud/{compose.tls.yaml,Caddyfile,README.md}` 已包含 `!reset []` 去本地端口、六席独立子域名、Caddy HSTS 与 Go RE2 两步 `Set-Cookie` `; Secure` 重写（本机 `caddy:2.10` `caddy validate` + `caddy adapt` 已通过）；
  - `tools/deploy/rotate-seat-tokens.ts`（显式轮换 `seatEpoch` 与 `--revoke-browser-only` 吊销 30 天浏览器会话）、`tools/deploy/{backup,restore}-local.sh`、`tools/deploy/Dockerfile` 分层缓存与 `tools/deploy/verify-docker.ts` 已就绪（见 [加固 Note](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md) · [分档缓存 Note](../../../notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)）；
  - `.github/workflows/docker-smoke.yml` 已接入窄路径 `ubuntu-latest` 容器验证（待远端首次实跑）。
- **未启动 / 缺失**：真实云主机、DNS、ACME 证书、生产模型凭据与外部设备异地验收窗口。
- 预检/审计依据：[S4 上云前置检查与阻塞点](../research/remote-agent-file-collaboration/2026-12-19-s4-preflight.md) · [原生能力审计](../research/remote-agent-file-collaboration/2026-12-19-dsh-native-capability-audit.md) · [cloud 模板前置](../../../tools/deploy/cloud/README.md)。

## 开工前提：5 项外部输入（缺一即保持 blocked）

1. **目标云主机与执行环境**：可 SSH 的主机（地址 / 账号 / 密钥授权、OS 版本）、Docker + Compose 可运行、能出网到 ACME、允许持久卷；或明确授权可用的 DEV 主机。
2. **域名与 TLS**：`hub.<domain>` 与六个角色独立子域名（`ceo` / `cfo` / `cmo` / `vp-eng` / `vp-sales` / `coo`）DNS A/AAAA 指向该主机、80/443 可达；TLS 方式 = Caddy ACME 邮箱或自有证书。**DSH browser-auth 不认 `X-Forwarded-Proto`，不能做路径前缀共域**，必须每席独立 origin。
3. **私有网络边界**：公网只暴露 443（+ ACME 80、运维 SSH），Hub 与节点内部端口（如 3180–3186）不得裸露公网；或指定私网方案（Tailscale / WireGuard / VPC）替代公网域名路线。
4. **生产模型凭据与预算**：`DEEPSEEK_API_KEY` 注入方式（0600 env 或 secret，不落 Git/日志、不打印）与预算上限。
5. **真实验收窗口与授权**：至少一台真实外部设备/异地网络，能完成「异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销」验收；并确认旧设备吊销手段：轮换 `DSH_NODE_TOKEN_*` / `DSH_HUB_TOKEN_*` + 重启容器（及是否另接 `device-hub` 快路径）。

另需用户确认：部署目录定名（保持 `tools/deploy/` 还是迁根 `deploy/`）；参与席位（至少 CEO + CFO，建议 3 席含 CMO）及每席域名/端口规划。

## 恢复顺序（外部输入到齐后再做）

1. 按 [cloud 模板前置](../../../tools/deploy/cloud/README.md) 核对云主机、六席子域名、80/443、Docker + ACME 与安全组。
2. 复制 `runtime/deploy/s4-local.env` → `runtime/deploy/s4-cloud.env`（token 保持不变、不入 Git），追加 `DSH_ACME_EMAIL`、`DSH_CEO_DOMAIN` … `DSH_COO_DOMAIN`。
3. 部署：`docker compose --env-file runtime/deploy/s4-cloud.env -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml up -d --build`，确认 `ps` / Caddy 证书日志 / 各 `dsh web:` URL 健康。
4. **先做 `device-hub` + `remote-connection` 小 spike**（[原生能力审计](../research/remote-agent-file-collaboration/2026-12-19-dsh-native-capability-audit.md)：设备目录为内存态，重启后离线设备行会丢）：在线退登作快路径；跨重启吊销保留 token 轮换 + 容器重启 SOP 为强制兜底。
5. 执行四项真机硬认证并留脱敏证据：异地浏览器连回六子域名、合盖过夜咨询（一档代答 + 二档挂起）、换机接管（完整状态延续）、旧设备吊销（旧凭据与 30 天 Cookie 立即失效）。
6. 回填云端备份/恢复 SOP 与 S4-cloud 认证 Note，用户确认后归档本卡并推动 [2026-12-18 RFC](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md) 毕业。

## 范围与排除项

- **范围内**：真实云主机部署、每节点独立子域名 + TLS、异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销、`device-hub` spike 与云端备份/恢复实演。
- **排除**：不改 `vendor/dsh/`（P0）；不重复做 Part 1 / 2B / S4-local 本地打磨与 keyless 用例。

## 验收标准

| 面 | 命令 / 证据 | 断言 | 红形态 |
|---|---|---|---|
| 模板与配置预检 | `pnpm exec tsx tools/deploy/verify-docker.ts --quick` | base + cloud compose 与 `Caddyfile` HSTS / `Set-Cookie` `; Secure` 校验通过 | 任一配置或 RE2 正则报错 → 红 |
| 真机部署与 TLS | `docker compose --env-file runtime/deploy/s4-cloud.env -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml up -d --build` | 公网仅暴露 80/443；6 子域名证书有效；异地浏览器正常登录并收发消息 | 内部端口裸露/证书失败/Cookie 缺 `; Secure` → 红 |
| 合盖过夜与换机接管 | 真实外部设备跨夜 + 新设备实测脱敏记录 | 合盖期间一档代答带非终局标、二档挂起待答；换机后完整状态与会话延续 | 失联/丢状态/越权读私有盘 → 红 |
| 旧设备吊销 | `tools/deploy/rotate-seat-tokens.ts --env /env/s4-cloud.env --hub-url http://hub:3000 --roles <role> --revoke-browser --apply` + 容器内 `node --import tsx/esm tools/deploy/rotate-seat-tokens.ts --revoke-browser-only --node-home /data/home --apply` + 重建容器 | 旧 Hub token 立即 401；旧设备 30 天浏览器 Cookie 立即失效 | 旧 token 仍 200 或旧 Cookie 仍可访问 → 红 |

## 关闭条件

5 项外部输入到齐，上表全部真机硬认证通过，留下脱敏证据、S4-cloud 认证 Note 与用户确认记录后归档本卡。
