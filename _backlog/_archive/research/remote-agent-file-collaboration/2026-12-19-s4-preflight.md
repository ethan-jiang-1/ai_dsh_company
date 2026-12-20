---
topic: S4 上云前置检查与阻塞点
intent: 记录 S4 真实部署/认证所需的主机与凭据条件、2026-12-19 本机预检结果和恢复路径
---

# S4 上云前置检查与阻塞点（2026-12-19）

## 结论

**S4 未开始真实部署，停在 S4 门。** RFC S4 要求真实部署到用户提供的主机/网络/凭据，并验收
「异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销」；当前任务输入和仓库里都没有指定
S4 主机/域名或网络授权。本机 Docker 可用于模板构建（docker CLI 存在；2026-12-19 手动启动
Docker Desktop 后 daemon 29.1.3 可用），但按 RFC 不能用本机模拟冒充 S4 认证。

## 已检查

- 仓库 `docs/`、`_backlog/`、环境变量：没有 `S4` / `docker-compose` / cloud host / domain 的
  目标与授权记录；`runtime/` 也没有 S4 目录。
- `~/.ssh/config` 有若干主机别名（含 `DEV-OCEANUS`、PRD 等），但仓库无“用于 S4”的授权记录。
- 对 `DEV-OCEANUS` (`3.1.23.222`, `test.pem`) 做只读连通性探针：SSH banner exchange 超时；
  未向其他主机发送写操作。
- 同轮只读探针：`huibo`（本地 mDNS 名解析失败）、`100.92.184.89`（banner timeout）、
  `100.108.44.68`（banner timeout）、`1.13.0.45`（connect timeout）均不可达；未向任何主机
  发送写操作。没有已确认的 S4 目标。
- Docker CLI `/usr/local/bin/docker` 与 Compose v2.40.3 存在；初始 daemon 未启动，`open -a Docker`
  后 Docker Server 29.1.3 就绪（仅本机）。
- 没有创建/修改任何 S4 compose、Dockerfile、云端卷或网络。

## 恢复所需（用户提供）

1. S4 的目标主机（可 SSH 到）与凭据授权（或明确可用的 DEV 主机）+ 是否允许持久卷；
2. 选定网络形态：私有网络（默认，Tailscale/WireGuard）或每节点独立子域名 + TLS/Caddy；
3. 节点席位（至少 CEO/CFO 两席，建议 3 席）与域名/端口规划；
4. 云端 `DEEPSEEK_API_KEY` 的注入方式（不落 Git；仅容器 env / secret）；
5. 备份目的地与旧设备吊销批准（轮换签名私钥/重启容器）。

## 下一步（恢复后）

- 先做 Docker 模板：Hub + 每节点独立容器/卷、容器 NIC IP 动态 `--host`、
  `--trusted-host`/`--public-url`/固定 `logoutRealm`、每节点独立子域名、反代关闭缓冲/WS 长连超时；
- Hub `node:sqlite` 单文件备份与恢复演练、节点 home/owner/duty 盘持久卷；
- 保护 `.env`/凭据并验证浏览器远程连接、合盖过夜、换机接管、旧设备吊销；
- 只有在真实目标上跑完这些证据后，才可把 S4 行标绿并收尾 RFC。

## 第 2 轮复核（2026-12-19 07:41）

- 工作树仍干净（HEAD dd81ca2a）。
- 重探 `3.1.23.222`、`100.92.184.89`、`100.108.44.68`、`1.13.0.45`：全部 SSH 超时。
- 仍无用户指定主机/网络/凭据；`update_goal blocked` 因“需连续 3 个 goal round”被拒，goal 保持 active。
