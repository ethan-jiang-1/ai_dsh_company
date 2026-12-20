# S4-cloud · 每节点独立子域名 + TLS 模板

> **未认证，仍 blocked**：这里只有模板。真实主机、DNS、ACME 证书、异地浏览器、合盖过夜、
> 换机接管、旧设备吊销都必须落到用户提供的主机/网络/凭据后再验；本机 Docker 不能代替。

## 拓扑

```
Internet ──80/443──► company-s4-caddy (Caddy TLS, one site per seat)
                       ├── https://ceo.example.com       → ceo:3000
                       ├── https://cfo.example.com       → cfo:3000
                       ├── https://cmo.example.com       → cmo:3000
                       ├── https://vp-eng.example.com    → vp-eng:3000
                       ├── https://vp-sales.example.com  → vp-sales:3000
                       └── https://coo.example.com       → coo:3000
       company-s4-net (private bridge): six seat containers + company-s4-hub (internal only)
```

- **每个节点独立 origin**：DSH `browser-auth` 不认 `X-Forwarded-Proto`，所以不能用路径前缀把
  多节点揉在一个域名下；`Caddyfile` 为六个子域名分别发证、分别反代。
- `compose.tls.yaml` 用 `ports: !reset []` 移除 base 的 node/hub loopback 端口；公网只暴露 Caddy，并为 Hub 与六席显式设置 `restart: unless-stopped`（与本地 base `compose.yaml` 的 `restart: "no"` 解耦）。
- Caddy 反代保留 `Host` 并关闭缓冲（`flush_interval -1`）；长连接/SSE 不积压。因后端使用内网明文 HTTP，
  DSH 签发的 30 天会话 Cookie 不含 `; Secure`，`Caddyfile` 的 `dsh_node` 片段用 Go RE2 安全的两步
  `header_down Set-Cookie` 幂等补写 `; Secure`，并下发 `Strict-Transport-Security`。80 端口仅用于
  ACME HTTP-01 与自动 HTTPS 跳转。
- 节点入口仍绑定容器 NIC IP（不能绑 `0.0.0.0`）；`DSH_NODE_PUBLIC_URL`/`DSH_NODE_TRUSTED_HOSTS`
  在 override 中改为各自 `https://<subdomain>`。

## 前置

1. 一台可 SSH 的云主机；六个子域名 A/AAAA 指向它；80/443 可达公网；主机能跑 Docker 并访问 ACME。
2. 安全组/防火墙只放 80/443（及运维 SSH），**不要**把 3180–3186 或容器端口暴露公网。
3. 从本地 env 复制一份（token 保持不变；不要提交）：

   ```sh
   cp runtime/deploy/s4-local.env runtime/deploy/s4-cloud.env
   # 编辑 runtime/deploy/s4-cloud.env，追加：
   #   DSH_ACME_EMAIL=ops@example.com
   #   DSH_CEO_DOMAIN=ceo.example.com
   #   DSH_CFO_DOMAIN=cfo.example.com
   #   DSH_CMO_DOMAIN=cmo.example.com
   #   DSH_VP_ENG_DOMAIN=vp-eng.example.com
   #   DSH_VP_SALES_DOMAIN=vp-sales.example.com
   #   DSH_COO_DOMAIN=coo.example.com
   ```

   字段样例见 [`env.example`](./env.example)。`prepare-env.ts` 生成的 token 不打印；不要把它们
   写进 Git 或日志。

## 启动

```sh
docker compose --env-file runtime/deploy/s4-cloud.env \
  -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml up -d --build

docker compose --env-file runtime/deploy/s4-cloud.env \
  -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml ps

# Caddy 证书状态（看 ACME/HTTPS 是否成功）
docker compose --env-file runtime/deploy/s4-cloud.env \
  -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml logs caddy

# 各节点 URL（含 token；把 <role> 换成 ceo/cfo/cmo/vp-eng/vp-sales/coo）
docker compose --env-file runtime/deploy/s4-cloud.env \
  -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml logs <role> | grep 'dsh web:'
```

然后从**另一台设备/另一个网络**打开 `https://<role-domain>/?token=...`。只有这时才有资格做
S4-cloud 的异地浏览器、合盖过夜、换机接管、旧设备吊销认证；本文件不把模板写成认证通过。

## 换机接管 / 旧设备吊销（SOP）

- **接管**：新主机上拉同一份仓库与 `runtime/deploy/s4-cloud.env`，重新建卷/恢复 hub DB 和该席位的
  home/workspace 备份；旧主机停掉对应容器。`hub-entry.ts` 启动不覆盖已有席位（避免回滚 `seatEpoch`，
  见 BUG-764）；若 `.env` 与库内 token 不一致会打印漂移告警，须显式运行下方轮换脚本。
- **旧设备吊销**：不要只在 UI 上登出，也不要只改 `.env` 后重启（那会导致节点 401 而旧 Hub token 与
  30 天浏览器 Cookie 仍有效）。在私有网络 `company-s4-net` 内显式轮换：

  ```sh
  # 1) 绑定挂载目录（勿单文件 bind-mount s4-cloud.env，否则 Linux 原子 rename 会报 EBUSY），
  #    调 Hub POST /seats（省略 seatEpoch 自动递增）并原子写回 /env/s4-cloud.env（0600）；默认 dry-run，--apply 实跑
  docker compose --env-file runtime/deploy/s4-cloud.env \
    -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml \
    run --rm --no-deps -v "$(pwd)/runtime/deploy:/env" --entrypoint node ceo --import tsx/esm \
    tools/deploy/rotate-seat-tokens.ts --env /env/s4-cloud.env --hub-url http://hub:3000 --roles ceo --revoke-browser --apply
  # （随后在目标席位容器内清 browser-session 并重建容器）
  docker compose --env-file runtime/deploy/s4-cloud.env \
    -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml \
    exec ceo node --import tsx/esm tools/deploy/rotate-seat-tokens.ts --revoke-browser-only --node-home /data/home --apply
  docker compose --env-file runtime/deploy/s4-cloud.env \
    -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml up -d --force-recreate ceo
  ```

  旧 Hub token 立即 401；删除 `$DSH_HOME/.credentials.yaml` 的 `client-connection/browser-session` 并重建
  容器后，旧设备 30 天浏览器 Cookie 立即失效。
- **不要**用把 `DEEPSEEK_API_KEY` 放进 Git 的方式“方便重启”；只走 env / secret。
- 备份/恢复的具体命令待 S4-cloud 真主机验证后回填；本模板不伪造 SOP 认证。

### 原生 device-hub 选项（尚未集成）

DSH 0.3.0-rc.2 的 `device-hub` + `remote-connection` 提供设备目录、二维码/审批配对和设备退登；
Token 认证包会在设备退登时撤销该设备关联的浏览器凭据。它可能比“轮换 token + 重启”更贴近
旧设备吊销，但目前未接入本模板。真主机认证前先做 device-hub spike：验证**重启后的设备列表与
退登**（评审记录过目录内存态/重启后设备 id 丢失的风险），通过才用它做主路径，token 轮换保留
为兜底。审计见 [DSH 原生能力审计](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-19-dsh-native-capability-audit.md)。

## 没有公网域名时

按 RFC 默认可走私有网络（Tailscale/WireGuard）：不要用本文件的公网 TLS override；在私有网络
内用 base compose + 私网地址配置 `DSH_NODE_PUBLIC_URL` / trusted host，并限制端口只在私网
接口。该路线同样需要真实跨设备主机才能认证，当前同样 blocked。
