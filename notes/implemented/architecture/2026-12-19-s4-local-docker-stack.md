# Agent Note: S4-local 六席 Docker 栈独立于云端 TLS 认证

Status: implemented

> Owns: `tools/deploy/compose.yaml`
> Pin: `tests/tools/deploy-assets.spec.ts`
> Supersedes: 无

> （2026-12-19）

## 问题

S4 的真实主机/网络/凭据还没到位，但用户要求先把本机能圈起来的部分做完。若继续拿 dev:team
的 3 节点验收子集当默认部署，就会把「每角色独立节点」误呈现为三个本机角色；若把本地
loopback 栈写成 S4 认证，又会把未验的异地浏览器、合盖过夜、TLS、换机/吊销写成通过。
需要一条独立的本地部署面，和一条明确未认证的云端 TLS 模板。

## 决定

- **S4 劈成两半**：S4-local 本机 Docker 栈现在做；S4-cloud 需要用户提供真实主机/网络/凭据，
  缺条件时 blocked；本地模拟不冒充云端验收。
- **六席一角一节点**：`tools/deploy/compose.yaml` 起 1 个 Hub + 6 个独立角色容器
  （ceo/cfo/cmo/vp-eng/vp-sales/coo），固定容器名 `company-s4-*`、独立 home/workspace 卷、
  私有 Docker 网络 `company-s4-net`；每个节点只用 `127.0.0.1` 的 3180–3186 本地端口，无 TLS。
- **节点入口自持**：`tools/deploy/node-entry.ts` 为每个容器种自己的 DSH home、公司盘、duty 盘、
  最小 company profile 和 `collaboration.json`（空卷写种子，重启保留既有已同步 `seats` 快照）；监听容器 NIC IP（拒绝 `0.0.0.0`），传
  `--public-url`/`--trusted-host`；`hub-entry.ts` 独占 `node:sqlite` DB 并只初始化缺失席位的 token；
  `prepare-env.ts` 把随机 token 写入 `runtime/deploy/s4-local.env`（0600、gitignored）。`compose.yaml` 为 Hub
  配置 `/health` 健康检查且六席 `depends_on` 等待 `service_healthy`；`Dockerfile` 排除宿主预编译 `bin/`
  并在镜像内用上游 `build.ts --host-addon-only` 编译容器平台 `system.node`。
- **容器重建 writer lease 防误锁（BUG-760）**：`lease.ts` 的 `LeaseHolder` 可选记录 `procStartToken`
  （Linux 由 `/proc/sys/kernel/random/boot_id` + `hostname` + `/proc/1/stat` + `/proc/<pid>/stat` 组成）。
  锁新鲜但指纹与当前活 PID 不一致时直接按 stale 接管并给出 `fingerprint mismatch` 告警，避免容器重建复用低位 PID
  导致席位永久 `dataBlocked=true`。
- **备份/恢复是整卷替换**：`backup-local.sh` 短暂停栈、打包全部 13 个命名卷、自动重启；
  `restore-local.sh <archive> --yes` 先清空 13 卷再解包，避免“覆盖不删新增文件”的假恢复。
- **云端单独一层**：`tools/deploy/cloud/` 的 override 用 `!reset []` 移除全部 node/hub 端口，
  设每席 `https://<subdomain>` 的 public/trusted host，并加 Caddy（一席一子域名、保留 Host、
  `flush_interval -1`）。base compose 永远不写 TLS；cloud 模板未认证前仍不算 S4 完成。
- **缺省席位是「不在名册」**：multi-node 中未出现在席位表的角色 position 为 `unlisted`，UI 显示
  「不在名册」且无本机动作；显式 `mode:local` 仍是 local，旧单机 DOM 不变。
- **工具面规则**：`tools/deploy/` 成为 tools 的第四个用途组；`tools/AGENTS.md` 给出选家导航；
  `runtime/deploy/` 登记为 runtime 第九个封闭槽位。

## 备选方案

- **3 节点子集当 S4-local 默认**：违背「每角色独立节点」，且把未部署角色显示成本节点，否。
- **一个容器里跑 dev:team 的全部席位**：失去独立 home/卷/容器边界，也不是云端部署形状，否。
- **TLS 直接写进 base compose**：本地无域名/证书也要起 Caddy，且让 local 与 cloud 揉在一起，否。
- **共享宿主 network + 一个 DSH_HOME**：退回单 Host 共享盘，隔离与持久卷都丢了，否。
- **把 S4 env 塞进 harness-home 或 tmp**：它不是 DSH home，也不该被短期清理；单列
  `runtime/deploy/` 槽位，否。

## 后果

- 买到：六个角色真的各起一个容器、各有自己的 home/workspace/duty 盘；容器/卷/端口名字可读；
  本地 Docker 可实际构建启动；云端 TLS 模板可单独 review；缺省角色不再被误标为「本节点」。
- 付出：镜像要在 Docker 内做 root + vendor 两套依赖安装与 company-pack 构建；本地起七容器
  占端口/内存；`runtime/deploy/` 的 env 不自动清；本地栈只绑定 loopback，**不是** S4-cloud 认证。
- S4-cloud 的异地连回、合盖过夜、换机接管、旧设备吊销仍等真实主机/网络/凭据。
- `procStartToken` 边界：升级前无指纹的旧锁与非 Linux 宿主（无 `/proc`）仍回退 120s `mtime` 过期窗口；
  备选“删除锁文件后再启动”只在手动运维兜底，无法防 `docker compose up -d --build` 自动重建。

## 验证

- `tests/tools/deploy-assets.spec.ts` 钉六席服务/容器名/卷/loopback 端口，以及 cloud override
  只剩 Caddy 的公网端口；改错一个容器名或删一席会红（红形态已实跑）。
- `tests/lib/company/viewer-seats.spec.ts` 与 `tests/client/ux/company-hq.spec.ts` 钉 `unlisted`
  与「不在名册」徽标；改回 local 会红。
- `tests/repo/structure/runtime-layout.spec.ts` + `docs/contracts/runtime.md` 钉 `runtime/deploy`
  槽位；缺登记会红。
- 真栈：镜像构建、七容器启动、CEO 节点 headless 浏览器看到 1 个「我的席位 · 本节点」+ 5 个
  「其他席位 · 独立节点」；cloud override 经 `docker compose config`，Caddyfile 经真
  Caddy 容器 `caddy validate`。这些是本机/模板证据，不替代 S4-cloud 认证。
- 备份/恢复演练：备份产出 0600 tgz；写入 CEO home 的 marker 经恢复后消失、七容器重启；
  首次演练曾发现 tar 覆盖不删 marker，改成先清空卷后重跑通过。
- 后续加固：[S4 席位轮换吊销、Caddy Cookie/HSTS、容器全量构建与备份恢复原子性加固](../bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md)。
- 验证分档与缓存分层：[S4 Docker 验证分档、Dockerfile 分层缓存与窄路径 Linux 容器 CI](./2026-12-21-docker-verification-tiering-and-build-caching.md)。
