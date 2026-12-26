# tools/sim/deploy/ · Docker 多容器高保真隔离与协作模拟

> **给 fresh agent 的一站式总览**：读完本页即可完全掌握「本仓如何在本机 Docker 下低成本、高保真地模拟真实多机/多角色远程协作环境」，以及每个相关文件在哪里、怎么跑、边界是什么，不需要再去翻零散文档。

---

## 一、它模拟什么，不模拟什么（边界一目了然）

### 模拟并证明的核心问题（覆盖未来绝大多数实施形态）
1. **每个角色一个独立节点（独立容器 + 独立持久化卷）**：每个席位运行独立 Node.js / DSH 进程，拥有完全独立的 `DSH_HOME`（`/data/home`）、owner 公司盘（`/data/workspace`）与代班隔离盘（`/data/home/duty-workspace`），零共享磁盘。
2. **跨容器 Hub 协作**：所有席位只通过私有 Docker 网络 `company-s4-net` 访问唯一的 `company-s4-hub`（持有 `node:sqlite`），按各自 Bearer token 认证，完成共享文档同步（CAS 并发控制 + 归属写权 403）、结构化通知收件箱投递与跨容器代班委派（`CEO 容器 → Hub → CFO 容器 duty-workspace`）。
3. **Linux 生产运行时保真**：镜像在 Linux 容器内构建与运行（`node:24.23.0-bookworm-slim`），内置目标架构原生 `system.node`、`landlock-run` 与 `bubblewrap` 沙箱，验证容器内受限 bash 沙箱与运维 CLI。

### 明确不在此模拟的事项（2026-12-26 已拍板）
- **不做本机 Caddy 自签 TLS 模拟，也不做局域网 / Tailscale 暴露**：本地只通过 `127.0.0.1:3180–3186` 回环端口访问，不给本地 `compose.yaml` 塞 TLS 或内网穿透垫片。
- **真实云主机 S4-cloud 认证（公网域名 ACME TLS、异地浏览器、合盖过夜、换机接管）已显性叫停挂起**：上线前再按触发条件拽回，详见 [S4-cloud 叫停卡](../../../_backlog/_archive/suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 与 [重开触发器](../../../_backlog/triggers.md)。
- **不进日常 CI / `pre-push` / `pnpm test`**：只在重大节点（改容器构建链、改协作/Hub 协议、升 `vendor/dsh` pin、发版/上线前）手动跑 `pnpm deploy:sim`。

---

## 二、文件全景地图（东西都在哪）

| 路径 | 职责 |
|---|---|
| [`tools/sim/deploy/run.ts`](./run.ts) | **模拟总入口**（`pnpm deploy:sim`）：拉起容器栈并依次跑 5 套真容器隔离/协作/沙箱/真模型验收 |
| [`tools/lib/dev/deploy-sim.ts`](../../lib/dev/deploy-sim.ts) | `deploy:sim` 的 keyless 纯逻辑辅助（CLI 参数解析、卷隔离唯一性断言、`collaboration.json` 校验、汇总表；位于 `tools/lib/` 受仓库分层守卫覆盖） |
| [`tests/tools/deploy-sim.spec.ts`](../../../tests/tools/deploy-sim.spec.ts) | `deploy-sim.ts` 的 keyless 单元测试 |
| [`tools/deploy/Dockerfile`](../../deploy/Dockerfile) | **两阶段瘦身镜像配方**（`builder` → `bookworm-slim` `runtime`，`1.04 GB`，零编译器） |
| [`tools/lib/dev/materialize-deploy-runtime.ts`](../../lib/dev/materialize-deploy-runtime.ts) | 把 `pnpm deploy --legacy` 残留在外的 `vendor/dsh` 工作区软链物化到镜像内 `.vendor-pkgs/` |
| [`tools/deploy/compose.yaml`](../../deploy/compose.yaml) | 本机 7 容器编排（1 Hub + 6 席、13 个命名卷、私有网络 `company-s4-net`、`restart: "no"`） |
| [`tools/deploy/stack.ts`](../../deploy/stack.ts) | 日常快捷启停与汇总各席位 `dsh web` URL 的 CLI（支持 `--seats core|all|ceo,cfo`） |
| [`tools/deploy/prepare-env.ts`](../../deploy/prepare-env.ts) | 首次生成 `0600` 的 `runtime/deploy/s4-local.env`（随机 token + 从 dev 凭据读 `DEEPSEEK_API_KEY`，只写不打印） |
| [`tools/deploy/hub-entry.ts`](../../deploy/hub-entry.ts) | `company-s4-hub` 容器入口（初始化 SQLite、注册席位、检查 token 漂移） |
| [`tools/deploy/node-entry.ts`](../../deploy/node-entry.ts) | 单席位容器入口（初始化独立盘/profile/`collaboration.json`，直接以编译态 `bin.js` 拉起 `dsh`） |
| [`tools/deploy/verify-sandbox.ts`](../../deploy/verify-sandbox.ts) | 容器内 Linux 沙箱真探活（`@deepseek-ai/dsh-sandbox-local` confined bash） |
| [`tools/deploy/verify-docker.ts`](../../deploy/verify-docker.ts) | 轻量分档验证（`--quick` 校 compose/Caddyfile；全量做临时单席 + Hub 冒烟，自动清临时容器） |
| [`tools/deploy/rotate-seat-tokens.ts`](../../deploy/rotate-seat-tokens.ts) | 席位 Hub token 轮换（递增 `seatEpoch`）与浏览器会话密钥吊销 |
| [`tools/deploy/backup-local.sh`](../../deploy/backup-local.sh) · [`restore-local.sh`](../../deploy/restore-local.sh) | 离线整卷（13 卷）备份与恢复 |
| [`tools/deploy/cloud/`](../../deploy/cloud/) | 云端真主机用的 Caddy TLS override 模板（本地模拟不启用） |

---

## 三、瘦身运行时架构（为什么能从 6.13 GB 压到 1.04 GB 且 2 秒启动）

1. **零外网依赖、零改动 `vendor/dsh/`**：`builder` 阶段严格使用钉 SHA 的 `vendor/dsh`（`policy §P0` 零改动），在 BuildKit pnpm cache mount 中安装依赖并构建 `vendor-runtime` + Linux 原生 `system.node` + `landlock-run` + `packages/company-pack`。
2. **上游生产闭包导出**：用上游 `vendor/dsh/python/sdk-runtime/package.json`（`dsh-python-runtime-closure`）执行 `pnpm --dir vendor/dsh --filter dsh-python-runtime-closure --prod --config.auto-install-peers=true --config.shamefully-hoist=true deploy --legacy /opt/dsh-stage/dsh`，一次性带齐 `@deepseek-ai/dsh`、`@deepseek-ai/dsh-web-app`、`@deepseek-ai/dsh-web-frontend` 与全部 `workspace:*` peer 依赖（如 `@deepseek-ai/dsh-scope`、`@deepseek-ai/cordis-plugin-group`），丢弃全部 devDependencies、测试工具、TypeScript/Vite/Playwright 与源码树。
3. **软链物化**：`materializeExternalWorkspaceSymlinks('/opt/dsh-stage/dsh', '/app/vendor/dsh')` 将残留指向 `vendor/dsh` 的 69 个工作区软链单副本物化进 `/opt/dsh-stage/dsh/.vendor-pkgs/`，并清理跨平台未安装的可选依赖悬空链（如 Linux 下的 `dsh-cua-macos`）。
4. **单份运行时依赖共享**：`runtime` 阶段基于 `node:24.23.0-bookworm-slim`（只装 `bubblewrap` + `ca-certificates`，零 `gcc`/`g++`/`make`/`musl-tools`），`/app/node_modules` 仅放 `tsx` + `yaml`（供容器入口与运维脚本使用），并将 `/app/packages/company-pack/node_modules` 软链到 `../../dsh/node_modules`，保证 `hub-entry`、`node-entry` 与 DSH 加载的 `company-pack` 共享同一套模块实例。
5. **去 `tsx` 直跑编译产物**：`node-entry.ts` 检测到 `/app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` 时直接用 `node` 启动编译产物，跳过 6 份 `tsx` 运行时转译开销。

---

## 四、容器与端口拓扑

- **私有网络**：`company-s4-net`（容器间以服务名 `http://hub:3000`、`http://ceo:3000` 互通）。
- **命名数据卷（共 13 个）**：`company-s4-hub-data` + 每席 2 个（`company-s4-<role>-home` 挂 `/data/home`，`company-s4-<role>-workspace` 挂 `/data/workspace`）。
- **本地回环端口映射**（仅 `127.0.0.1`）：Hub `3180`，CEO `3181`，CFO `3182`，CMO `3183`，VP-Eng `3184`，VP-Sales `3185`，COO `3186`。

---

## 五、常用命令（开箱即跑）

```sh
# 0) 首次准备 gitignored env 文件（0600，自动写入随机 token 与本机 DEEPSEEK_API_KEY；已有文件默认拒绝覆盖，更新需 --force 或进程环境变量）
pnpm exec tsx tools/deploy/prepare-env.ts

# 1) 默认快排模拟（Hub + CEO/CFO/CMO 4 容器，keyless 证明隔离 + 隐私金丝雀 + Hub 同步/CAS + 沙箱 + 运维 CLI）
pnpm deploy:sim

# 2) 重建最新瘦身镜像 + 跑真模型跨容器协作验收（需 DEEPSEEK_API_KEY）
pnpm deploy:sim --build --live-llm

# 3) 全量 6 席（7 容器）P-E-V 盲验命令（按需追加 --build；注入一次性 Nonce 并导出零结论纯坐标 Trace Manifest）
pnpm deploy:sim --seats all --live-llm --nonce pev-20261226-demo --manifest runtime/tmp/pev-manifest-pev-20261226-demo.json

# 4) 手工查看各席位 Web UI 链接 / 状态 / 停栈（保留 13 个命名卷）
pnpm exec tsx tools/deploy/stack.ts urls --show-token
pnpm exec tsx tools/deploy/stack.ts status
pnpm exec tsx tools/deploy/stack.ts down
```

> **P-E-V 盲验与事后痕迹口径**：
> - 凡对外证明 `deploy:sim` 模拟结果成立，必走 [pev-verification](../../../.agents/skills/pev-verification/SKILL.md)（Planner 定验收合同与 `--nonce` → Executor 跑完留现场、只交 `--manifest` 退出并 `kill` → 独立 Validator 零转述盲查）。
> - **哪些痕迹持久保留供 Validator 查证**：7 个活体容器/进程、13 个命名卷、`collaboration.json`、`company-s4-hub:/data/hub.sqlite`（含 `sim-notice-<nonce>`、`sim-<nonce>` 文档记录及 `consult`/`result` 行）、`company-s4-cfo` 收件箱 `collaboration-inbox.json`、以及 CEO 与 CFO `duty-*` 的 `.jsonl.zstd` 会话日志。
> - **哪些不落盘或会清理（写验收合同时勿误判）**：`run.ts` 在 `finally` 中会自动删除各席容器内临时金丝雀文件与 `deliverables/sim-<nonce>` 草稿目录；Suite 4（`verify-sandbox.ts` 与 `rotate-seat-tokens.ts` dry-run）只输出 stdout，Validator 如需复核可直接只读重跑；`--seats all --live-llm` 的真模型委派（Suite 5）覆盖 **CEO → Hub → CFO** 一对跨容器委派，其余 4 席证明的是独立容器/独立卷/Web UI/`collaboration.json` 隔离。

> **运行后状态与排障提示**：
> - `pnpm deploy:sim` 结束后会自动删除各席容器内临时写入的金丝雀与模拟草稿文件，并**默认保留运行中的容器栈**以便你直接打开 Web UI 观察（执行 `pnpm exec tsx tools/deploy/stack.ts down` 即可安全停栈且保留 13 个命名卷）。
> - 若本机 Docker 报 `docker-credential-desktop` 缺失，`run.ts` 与 `stack.ts` 已自动通过 `buildDockerSubprocessEnv()` 注入 macOS Docker Desktop socket；手动调 `docker` 时可临时加 `DOCKER_CONFIG=/tmp/docker-empty-config DOCKER_HOST=unix://$HOME/.docker/run/docker.sock`。

---

## 六、五套模拟验收矩阵

| 套件 | 证明对象 | 失败条件 |
|---|---|---|
| **1. Lean Runtime & Web UI Auth** | 镜像体积、运行容器零编译器（无 `gcc`/`musl-gcc`）、含 `bwrap`、Hub `/health` 200、各席 `401→303→200` Web UI 与容器内存占用 | 任一容器异常、残留编译器或 Web UI 认证失败 |
| **2. Per-Seat Isolation & Privacy Canary** | 各席独立 `/data/home` + `/data/workspace` 命名卷（零共享）、各自 `collaboration.json` (`self=role`)、CFO 私有金丝雀对 CEO 容器与 CFO `duty-workspace` 零可见 | 卷复用、`self` 错乱或私有金丝雀泄漏 |
| **3. Cross-Container Hub Sync & Auth** | 无效 token 401、跨席写文档 403、并发版本 CAS 409、CEO↔CFO 经 Hub 共享文档双向落盘同步 + 结构化通知收件箱送达 | 认证越权、CAS 失效或对端容器未同步落盘 |
| **4. In-Container Sandbox & Ops CLI** | 运行容器内真跑 `verify-sandbox.ts`（Linux confined bash）与 `rotate-seat-tokens.ts --revoke-browser-only`（dry-run） | 容器内沙箱或运维脚本不可用 |
| **5. Live LLM Multi-Container Collaboration（`--live-llm`）** | CEO 容器真会话委派 `cfo` → Hub 路由 → CFO 容器独立 `duty-*` 会话代答（带「非终局」）→ CEO 收到并完成 `turn/end`，全程私有金丝雀零泄漏 | 未走 Hub/CFO 容器、无「非终局」、未完成 `turn/end` 或金丝雀泄漏 |

---

## 七、实测瘦身与运行基准（2026-12-26 · macOS Docker Desktop `linux/aarch64`）

| 指标 | 初始单阶段 `bookworm` | 两阶段过渡版 | 当前 `dsh-python-runtime-closure` 瘦身版 |
|---|---:|---:|---:|
| 镜像体积 | 6.13 GB | 4.86 GB | **1.04 GB**（-83%） |
| 增量构建 + 单席全量冒烟（`verify-docker.ts`） | — | 92.5 s | **52.3 s**（其中 Hub + CEO Web UI 冒烟 **2.0 s**） |
| 4 容器快排模拟（`pnpm deploy:sim`，keyless 4 套件） | — | — | **3.9 s**（内存合计 ~747 MiB：Hub 90 MiB，每席 205–234 MiB） |
| 4 容器真模型跨容器协作（`pnpm deploy:sim --live-llm`，5 套件） | — | — | **11.0 s**（真模型跨容器委派往返 **6.7 s**，`非终局` 核验通过、0 金丝雀泄漏） |
| 全量 6 席 7 容器隔离模拟（`pnpm deploy:sim --seats all`，4 套件） | — | — | **6.8 s**（12 独立席位卷 + 1 Hub 卷，6 席全 `401→303→200`） |
