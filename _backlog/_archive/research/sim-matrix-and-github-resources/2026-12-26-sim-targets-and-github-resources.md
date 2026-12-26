---
topic: tools/sim 模拟矩阵占位与 GitHub 云端资源可行性调研
intent: 盘点 tools/sim 除本地 Docker 外的模拟域与运行载体占位边界，并基于本仓 Public 属性与实测 CI 证据评估 GitHub Actions 虚机、GHCR、KVM、Windows/ARM64 runner 与 Codespaces 的利用方案与红线
---

# `tools/sim/` 模拟矩阵占位与 GitHub 云端资源利用调研（2026-12-26）

> **证据口径**：本文严格区分「一手实测事实」（本轮 `gh` CLI 与仓内源码/文档核查）、「官方文档规格」（2026-12-26 据 `docs.github.com` 公开文档检索摘要）、「工程推论与建议」与「待决问题」。本轮只做 `_backlog/research/` 探索沉淀，不改代码、不立 issue、不执行 commit/push。

## 1. 一句话结论与探索背景

当前 [`tools/sim/`](../../../../tools/sim/README.md) 已落地 [`tools/sim/deploy/`](../../../../tools/sim/deploy/README.md)（基于 `1.04 GB` 瘦身镜像的 0 卷冷启本地 Docker 多容器栈 + 只读取证快照器 `inspect.ts` + 三方防串通审计器 `pev-audit.ts`）。围绕「除本地 Docker 外如何留占位」与「推更新后能借用哪些 GitHub 云端资源」，核心结论如下：

1. **占位设计（两轴拆解，不建空脚本）**：应拆成**横向模拟主题**（`tools/sim/<topic>/`）与**纵向运行载体**（`deploy` target）两轴显式登记；**不建议**为暂不支持项预建空 `.ts` 入口文件（会触发 `script-triggers`、`entry-import-graph`、`checks/INDEX.generated.md`、`asset-lanes` 与覆盖率棘轮负债）。推荐用文档支持矩阵 +（可选）纯逻辑 `--target` 枚举 fail-fast 提示。
2. **GitHub 资源利用（高杠杆切入点）**：一手 `gh repo view` 实证本仓为个人账户下 **`PUBLIC` 仓库**（`ethan-jiang-1/ai_dsh_company`）。依据 GitHub 公开文档，Public 仓库享有标准 hosted runner（`ubuntu-latest` x64、`ubuntu-24.04-arm`、`windows-latest`、`macos-latest`）免费无限分钟、`ghcr.io` 公开镜像免费存储与下行流量、标准 x64 Ubuntu runner 原生 Docker + `/dev/kvm` 嵌套虚拟化，以及个人 Codespaces 免费月额度。现有 `tools/sim/deploy/run.ts` 的全部 keyless 套件（1/2/3/4/4b/4c）几乎可直接搬到 `ubuntu-latest` 跑；性价比最高的组合是 **「GHCR `type=registry` 构建缓存（不挤占 10 GB `actions/cache`）+ 独立 `sim-deploy.yml` 跑全套 keyless 多容器模拟 + 按需 `ubuntu-24.04-arm` / `windows-latest` 平台验证」**。

---

## 2. `tools/sim/` 模拟矩阵：除本地 Docker 外的两轴盘点与占位设计

### 2.1 横向维度 — 模拟主题（`tools/sim/<topic>/`）全景

| 主题 | 状态 | 证明范围 / 目标缺口 | 依据与边界 |
|---|---|---|---|
| `deploy` | **已实现** | 本地 Docker 隔离 0 卷冷启多容器栈、隐私金丝雀、Hub 同步/CAS/403、运维演练（`--ops-drill`）、离线排队（`--fault-drill`）、多席 `--live-llm` | [`tools/sim/deploy/README.md`](../../../../tools/sim/deploy/README.md) · [`run.ts`](../../../../tools/sim/deploy/run.ts) |
| `cloud-tls` | **挂起 / 暂不支持** | S4-cloud 真实公网主机 + 6 席独立子域名 Caddy ACME TLS + `Set-Cookie; Secure` + 异地设备/合盖过夜/换机接管/旧设备吊销/`device-hub` spike | 受 5 项外部输入阻塞，见 [S4-cloud 叫停卡](../../suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 与 [triggers.md](../../../triggers.md)；2026-12-26 已明确不做本机自签 Caddy 与 Tailscale 过渡壳 |
| `multi-browser` | **未覆盖轴 / 高价值候选** | 多个独立 Playwright `BrowserContext` 同时连 CEO/CFO/COO 不同席位容器，验证 `request_signoff` 落门隔离、SSE 推送、跨席通知与代班 UI 联动 | 对应 [`docs/testing.md`](../../../../docs/testing.md) §5 明示的「未覆盖：多人 UX」与 [`docs/contracts/multi-human.md`](../../../../docs/contracts/multi-human.md) 的多浏览器 profile 分门语义 |
| `network-chaos` | **暂不支持 / 中长期候选** | 弱网高延迟、丢包、TCP 半开、网络分区、SQLite 锁冲突与数小时 Soak 内存泄漏（在 Linux Docker 网用 `tc netem` / `iptables` / `toxiproxy` 注入） | 现有 `--fault-drill` 仅覆盖 `docker stop/start` 干净停机；适合放在 GitHub Actions `ubuntu-latest`（单 job 最长 6h）按需跑 |
| `platform-matrix` | **部分缺口 / 低成本切入** | ① **Windows 原生环境**（路径 `..\` / UNC / 大小写与原生 CLI 冒烟）；② **Linux ARM64** 容器构建与运行（与 Apple Silicon / ARM 云服务器同架构免 QEMU）；③ 干净用户机跨 OS 全局安装体验 | macOS ARM 已有 `ci.yml` + `fresh-clone.yml`，Linux x64 已有 `docker-smoke.yml`；Windows 对应 [triggers.md](../../../triggers.md) 活触发器（BUG-180） |
| `scale-ha` / `k8s` / `im-channels` | **明确暂不支持 / 非当前目标** | K8s 多副本 HA、分布式写作锁、外部 IM（飞书/QQ/Telegram）真实企业 webhook 联调 | Hub 当前为单实例 `node:sqlite`；[`notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md`](../../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) 与 [`notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md`](../../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md) 已明确否决分布式锁与账号权限层；外部 IM 联调需真实企业应用与公网回调 |

### 2.2 纵向维度 — `tools/sim/deploy/` 运行载体（Target / Backend）占位矩阵

| Target ID | 状态 | 运行载体 | 适用场景与限制 |
|---|---|---|---|
| `local-docker` | **已支持（默认）** | 本机 Docker Desktop / Engine | 0 卷冷启多容器、快速排练、含 `--live-llm` 与 P-E-V 盲验 |
| `github-actions-linux` | **规划中（最易落地）** | GitHub `ubuntu-latest`（x64）/ `ubuntu-24.04-arm`（ARM64） | 干净临时 Linux VM 上验证全套 keyless 多容器模拟、`gitDirty=false` 天然锚定远端 SHA |
| `local-vm` | **暂不支持（Placeholder）** | Lima / Colima / OrbStack / Tart / QEMU-KVM | 独立内核、systemd、非容器裸机或真多机 LAN 拓扑；需本地虚拟化与镜像管理 |
| `cloud-ssh` | **暂不支持（Placeholder / 挂起）** | 真实远端云主机 + 公网 DNS/ACME | 真实 HTTPS / 异地设备 S4-cloud 认证；受 5 项外部输入阻塞 |
| `codespace-sandbox` | **暂不支持（Placeholder / 实验性）** | GitHub Codespaces（DinD + 私有端口转发） | 免本地装 Docker 的临时交互式 Web UI 试跑沙盒；不等价 S4-cloud 自有域名 ACME 认证 |
| `k8s` | **明确不支持（Placeholder）** | Kubernetes 多副本编排 | 架构非目标：单实例 `node:sqlite` Hub 不支持多副本共享状态 |

### 2.3 Placeholder 落地形态对比（避坑本仓门禁）

**为何不应预建空 `.ts` 入口文件**：本仓 `script-triggers` 门禁要求 `tools/` 入口带头注并登记到 `checks/INDEX.generated.md`，同时 `entry-import-graph.spec.ts`、`tools/lib/core/asset-lanes.ts` 与 `coverage:ratchet` 都会跟踪脚本面；空壳 `.ts` 文件既违反 [`docs/policy.md`](../../../../docs/policy.md) §P2 的精简纪律，也会制造虚假入口与无意义覆盖率债务。

| 方案 | 做法 | 优点 | 代价 | 建议 |
|---|---|---|---|---|
| **方案 P1（推荐）** | 在 [`tools/sim/README.md`](../../../../tools/sim/README.md) 挂「模拟域与载体支持矩阵」+ 在 [`tools/lib/dev/deploy-sim.ts`](../../../../tools/lib/dev/deploy-sim.ts) 定义极薄 `SIM_TARGETS` 枚举与 `--target <id>`（默认 `local-docker`；传已登记 placeholder 如 `cloud-ssh`/`local-vm`/`k8s` 时 fail-fast 打印明确理由与解封条件指针并退出非零，配单测钉住） | 零空壳文件；CLI 侧也能明确拦截并解释「为什么暂不支持」；未来接 `github-actions-linux` 或 `cloud-ssh` 可直接复用枚举 | 对 `deploy-sim.ts` 与 `deploy-sim.spec.ts` 有极小改动 | 推荐 |
| **方案 P2（更薄）** | 仅在 [`tools/sim/README.md`](../../../../tools/sim/README.md) 维护矩阵文档，不加 `--target` CLI 参数，等第二个真实载体实施时再引入枚举 | 改动面最小，零提前抽象 | 命令行用户无法在 `--help` 里直接看到载体占位列表 | 可选保守解 |

---

## 3. 本仓 GitHub 现状实证（2026-12-26 一手查证）

以下均为本轮通过 `gh` CLI 与仓库源码读取直接获得的事实：

- **仓库属性**（`gh repo view`）：`ethan-jiang-1/ai_dsh_company`，`visibility: PUBLIC`，`isPrivate: false`，`isInOrganization: false`。
- **既有 4 条工作流分工**：
  - [`.github/workflows/ci.yml`](../../../../.github/workflows/ci.yml)：`runs-on: macos-latest`，单作业认证宿主面（`docs_only` 快道或 `vendor-full-v3` 缓存 + `verify`/`test:checks`/`typecheck`/`lint`/`dup`/`coverage:ratchet` + 按面触发真浏览器与 tarball `company-entry`）。
  - [`.github/workflows/fresh-clone.yml`](../../../../.github/workflows/fresh-clone.yml)：`runs-on: macos-latest`，每周纯冷 `pnpm run setup` + `install-verify` + `install-channel`。
  - [`.github/workflows/docker-smoke.yml`](../../../../.github/workflows/docker-smoke.yml)：`runs-on: ubuntu-latest`，窄 `paths` 过滤 + 每周一 `03:30 UTC` 定时 `--no-cache`，仅跑 `tools/deploy/verify-docker.ts`（分工依据见 [2026-12-13 macOS-only 收敛卡](../../settled_issues/2026-12-13-retire-ubuntu-ci-macos-only.md) 与 [2026-12-21 Docker 验证分档 Note](../../../../notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)——绝不在 Linux 重跑宿主全量 `pnpm test`）。
  - [`.github/workflows/drift-eval.yml`](../../../../.github/workflows/drift-eval.yml)：`runs-on: macos-latest`，默认休眠、显式 opt-in `DEEPSEEK_API_KEY_EXTERNAL` 跑真模型漂移评测。
- **实测远端 `docker-smoke` 样本**（`gh run view`）：
  - **成功样本 `51511590572`**（`2026-12-24`）：`ubuntu-latest` 全量冷建 + 冒烟步骤耗时 **8m40s**（`04:45:08Z–04:53:48Z`，整 job **9m26s**），证实 GitHub 免费 Ubuntu VM 完整跑通本仓 Docker 镜像构建与 Web UI 冒烟可行。
  - **失败样本 `51811142179`**（`2026-12-25`，对应远端旧提交 `9e7b6af8`；本地 `feature/remote-multi-role-collaboration` 当前 ahead 9 commits 尚未推送）：`Dockerfile:26` 在干净 VM 上当场抓出 `ERR_MODULE_NOT_FOUND: file:///app/tools/lib/core/cpu-budget.ts`（后续本地提交已在 [`tools/deploy/Dockerfile`](../../../../tools/deploy/Dockerfile) 补齐 `COPY tools/lib/core/cpu-budget.ts`）。这是云端干净 VM 能捕捉本地构建缓存盲区的直接实证。
- **现有 `docker-smoke.yml` 的 3 处盲区**：
  1. 未接入 Buildx 远程缓存，每次冷建约 8–9 分钟；
  2. 只跑单席 `verify-docker.ts`（临时 Hub + CEO 首屏），未覆盖 `tools/sim/deploy/` 的多容器 0 卷冷启、跨席 403/CAS 409、隐私金丝雀、备份/恢复往返、token 热轮换与离线排队恢复；
  3. 未验证 `linux/arm64` 镜像（本机 Apple Silicon 验证与远端 x64 验证互不替代）。

---

## 4. GitHub 可借用资源全景评估（2026-12-26 官方规格对照）

> **来源说明**：下列硬件规格、免费额度和平台限制为 **2026-12-26 据 `docs.github.com` 公开文档检索摘要**；未在本仓实跑过的项目（`ubuntu-24.04-arm`、`/dev/kvm`、`windows-latest`、`ghcr.io`、Codespaces）均为文档规格与可行性推论，落地前需一次最小实测确认。

| GitHub 资源 | 官方规格 / Public 仓库免费额度 | 并发 / 时长 / 存储限制 | 能为 `tools/sim/` 干什么 | 明确不能干什么 |
|---|---|---|---|---|
| **`ubuntu-latest` (`ubuntu-24.04` x64) 标准 VM** | 4 vCPU / 16 GB RAM / 14 GB SSD；Public **免费无限分钟**；预装 Docker + Compose v2 | Free 并发上限 20 jobs；单 job 最长 6h（workflow 72h） | **主力云端模拟载体**：干净 VM 跑全套 keyless `deploy:sim`（`--seats all --ops-drill --fault-drill`）与 `inspect.ts`、数小时 `network-chaos` / Soak | 不可当常驻服务托管；14 GB SSD 偏紧 |
| **`ubuntu-24.04-arm` (ARM64) 标准 VM** | 4 vCPU / 16 GB RAM / 14 GB SSD（Cobalt 100 原生 ARM）；Public **免费无限分钟** | 同上（标准 runner 并发池） | 原生构建与验证 `linux/arm64` 瘦身镜像（与 Apple Silicon / ARM 云服务器同架构，免 QEMU 模拟损耗） | **不支持 `/dev/kvm`** 嵌套虚拟化；Private 仓不可免费用 |
| **`ubuntu-latest` + `/dev/kvm` 嵌套虚拟化** | 标准 x64 Ubuntu runner 提供 `/dev/kvm`（需 `udev` 规则赋权） | 共享 16 GB RAM / 14 GB SSD | 可在单台 VM 内起轻量 KVM microVM，模拟独立内核、systemd 或非容器真多机拓扑 | 受 14 GB SSD 限制，实操前需清理预装无用 SDK 释放空间 |
| **`windows-latest` (`windows-2025` x64 / `windows-11-arm`)** | 4 vCPU / 16 GB RAM / 14 GB SSD；Public **免费无限分钟** | 同上（标准 runner 并发池） | 补齐 [triggers.md](../../../triggers.md) 登记的 Windows 原生路径验证（BUG-180 `..\`/UNC/大小写）与 CLI 冒烟 | Windows runner 上 Docker 不跑 Linux 容器，不能承接本仓 S4 容器栈 |
| **`macos-latest` (`macos-15` / `macos-26` ARM64)** | 3 cores / 7 GB RAM / 14 GB SSD；Public **免费无限分钟** | Free 并发上限 **5 macOS jobs** | 原生 macOS 宿主测试、Playwright 浏览器与 npm 全局安装（现有 `ci.yml` / `fresh-clone.yml` 已在用） | **不支持嵌套虚拟化、无 Docker Desktop**，不能跑 Linux Docker 模拟 |
| **GHCR (`ghcr.io`)** | Public 镜像**存储与下行流量完全免费**；workflow 用 `GITHUB_TOKEN`（`packages: write`）推拉 | 须保持 package 为 public 才免配额 | 分发预建双架构瘦身镜像；**更关键：用作 Buildx `type=registry` 远程层缓存，不挤占 10 GB `actions/cache`**（保护 `ci.yml` 的 `vendor-full-v3` 免被 LRU 淘汰） | 禁止推送含密钥/env/真实会话数据的镜像 |
| **GitHub Actions Cache** | 每仓库 **10 GB** 免费；未访问 7 天 LRU 淘汰 | 跨工作流共享同一 10 GB 池 | 适合 pnpm / `vendor-full-v3` 缓存 | 不建议把大体积 Docker `type=gha` 层塞进来，易把 `vendor-full-v3` 挤出 |
| **Artifacts & Job Summary** | Free 账号 Artifacts 池 **500 MB**（与 Private Packages 共享）；Job Summary 免费无限 | Public 仓库 Artifacts 公开可下载 | 用 `GITHUB_STEP_SUMMARY` 展示脱敏模拟表与 `inspect.ts` 结果；必要时传小体积脱敏摘要 JSON（`retention-days: 7`） | **严禁**上传 env、backup `.tgz`、原始容器日志或未脱敏对话 |
| **GitHub Codespaces** | 个人 Free：**120 core-hours/月 + 15 GB 存储** | 停机仍持续计存储费，用完须删除 | 免本地装 Docker 的临时交互式沙盒（支持 DinD 与带 GitHub 鉴权的私有 HTTPS 端口转发），适合手机/异地临时试跑 Web UI | 不等价 S4-cloud 自有域名 ACME 认证，也不可长期常驻 |
| **GitHub Environments + Secrets** | Public 仓库可用环境审批门与环境级 Secrets | — | 隔离需真实 API Key 的 opt-in `--live-llm` 云端重型模拟（手动审批触发） | 绝不接 `pull_request_target` 或 fork PR |
| **Self-Hosted Runner** | 调度免费，机器自备 | — | 仅适用于**私有仓库**或自有隔离硬件 | **Public 仓库严重安全禁忌**：绝不可对公开 PR 开放（外部 PR 可 RCE 宿主机） |

---

## 5. 代码级可行性审计：`tools/sim/deploy/` 上 `ubuntu-latest` 的精确差距

逐项核对仓内现有源码后，将 [`tools/sim/deploy/run.ts`](../../../../tools/sim/deploy/run.ts) 迁移到 GitHub Actions `ubuntu-latest` 几乎无结构阻塞：

1. **Docker socket 兼容（零改动）**：[`tools/lib/dev/docker-verify.ts`](../../../../tools/lib/dev/docker-verify.ts) 的 `buildDockerSubprocessEnv()` 仅在 `process.platform === 'darwin'` 且未设 `DOCKER_HOST` 时注入 Docker Desktop socket；Linux runner 直连 `/var/run/docker.sock`。
2. **零交互 env 生成（零改动）**：[`tools/deploy/prepare-env.ts`](../../../../tools/deploy/prepare-env.ts) 支持 `--force`，在没有 `DEEPSEEK_API_KEY` 时也能正常生成全量随机 token 的 `runtime/deploy/s4-local.env`（`0600`）。`deploy:sim` 的套件 1/2/3/4/4b/4c 全是 keyless，今天就能跑通。
3. **14 GB SSD 磁盘预算风险（需前置设计）**：`ubuntu-latest` 可用盘约 14 GB，若在同一 job 内同时完成冷建 `builder` 阶段 + 13 个命名卷 + `--ops-drill` 临时备份归档可能偏紧。两条可行解法：① 从 `ghcr.io` 拉取预建 `1.04 GB` 瘦身镜像并 `docker tag` 为 `dsh-company-s4:local`，sim job 完全跳过 `builder`；② 在冷建 job 开头清理 runner 预装无用 SDK（如 .NET/Android/Haskell 等）释放空间。
4. **镜像名参数化（轻改动或 `docker tag` 绕过）**：[`tools/deploy/compose.yaml`](../../../../tools/deploy/compose.yaml) 与 [`run.ts`](../../../../tools/sim/deploy/run.ts) 当前写死 `dsh-company-s4:local`。对接 GHCR 既可仅在 workflow 中 `docker tag` 零改动接入，也可后续按需为 `run.ts` 补 `--image` 参数。
5. **与 `docker-smoke.yml` 现有契约隔离**：[`tests/tools/docker-verify.spec.ts`](../../../../tests/tools/docker-verify.spec.ts) 硬锁定了 `docker-smoke.yml` 的 `runs-on: ubuntu-latest`、`permissions.contents: read`、调用 `verify-docker.ts` 与 `--no-cache`、以及禁跑宿主 `pnpm test`。建议新建独立按需/窄触发工作流（如 `.github/workflows/sim-deploy.yml`），不破坏 `docker-smoke.yml` 既有合同。
6. **与 P-E-V 盲验纪律的关系**：GitHub Actions 干净 VM 可作为**第三方公证执行 + 机械取证（`B1`–`B4`、`B6`–`B7`，且 `gitDirty=false` 天然钉死远端提交）**；但 CI 自动跑完 `run.ts` + `inspect.ts` **不自动替代** `--live-llm` 场景的独立语义盲审（`B5`）。二者互补：CI 产出脱敏 `inspect.ts` 证据包与 Job Summary，必要时仍由独立 Validator 复核语义。

---

## 6. Public 仓库安全、成本与治理红线

1. **日志与 Artifact 零密钥、零原始会话**：Public 仓库的所有 Actions 日志与 Artifact 均**公开可读可下载**。严禁上传 `s4-local.env`、`s4-drill.env`、backup `.tgz`、原始 `docker logs`（含 `/?token=`）或未脱敏 `--live-llm` 对话。只允许上传通过 `findManifestNeutralityViolations` 检查的 Trace Manifest 与脱敏后的 `inspect.ts` 机械摘要。
2. **Keyed `--live-llm` 严格 opt-in 与防 fork 泄露**：沿用 [`.github/workflows/drift-eval.yml`](../../../../.github/workflows/drift-eval.yml) 模式——**严禁**使用 `pull_request_target`；对 fork PR / Dependabot PR 禁跑；仅限 `workflow_dispatch` + Environment 审批门，且固定 `DEEPSEEK_BASE_URL=https://api.deepseek.com/anthropic`。
3. **GitHub Acceptable Use Policy 与 [`docs/policy.md`](../../../../docs/policy.md) §P3**：严禁把 GitHub Actions 当常驻云主机替代 S4-cloud。所有模拟 workflow 必须设 `timeout-minutes`（如 ≤30m）与 `concurrency.cancel-in-progress: true`；推更新自动触发必须走窄 `paths` 过滤，不给日常文档或普通业务提交制造噪音。
4. **严守仓内铁律**：`vendor/dsh/` 绝对零字节改动（§P0）；不新增 `checks/gates/`、`checks/lanes/`、`probes/` 占封顶名额（§P2）；`ci.yml` 保持 macOS-only 单作业认证宿主面。

---

## 7. 推荐分阶段路线与待拍板问题

### 推荐分阶段路线

- **阶段 1（最小高 ROI，全免费 keyless）**：
  - 按方案 P1/P2 在 [`tools/sim/README.md`](../../../../tools/sim/README.md) 固化模拟域与载体支持矩阵占位；
  - 新增独立 `.github/workflows/sim-deploy.yml`，在 `ubuntu-latest` 上跑 `prepare-env.ts --force` → `pnpm deploy:sim --seats all --ops-drill --fault-drill` → `inspect.ts` → `GITHUB_STEP_SUMMARY` 输出 + `--cleanup`；
  - 可选：接通 GHCR `type=registry` Buildx 缓存与 `ubuntu-24.04-arm` 原生构建，避免挤占 10 GB `actions/cache`。
- **阶段 2（填补两项真实空白，仍免费 keyless）**：
  - 在 `windows-latest` 上跑轻量原生路径探针，评估收口 [triggers.md](../../../triggers.md) 的 Windows 触发器（BUG-180）；
  - 探索在 `tools/sim/` 下新增 `multi-browser` 子目录（拟名，尚不存在：`ubuntu-latest` 内拉起多容器 + Playwright 多 `BrowserContext` 验证「多人 UX」未覆盖轴）。
- **阶段 3（按需/触发驱动，当前仅留占位）**：
  - `network-chaos`（Linux `tc netem` 弱网/分区/Soak）；
  - `local-vm` / `/dev/kvm` 多轻 VM；
  - `codespace-sandbox`（`.devcontainer/devcontainer.json` 供免本地装 Docker 一键试跑 Web UI）；
  - `cloud-ssh`（维持挂起直至 S4-cloud 5 项外部输入齐备）。

### 待用户拍板的 4 个决策问题

1. **占位形态**：选 **方案 P1（推荐）**——文档矩阵 + `deploy:sim --target <id>` fail-fast 枚举占位（配单测钉住），还是 **方案 P2**——仅文档矩阵占位、暂不动 CLI？
2. **首批 GitHub Actions 接入范围**：是否先新建独立 `.github/workflows/sim-deploy.yml` 跑 keyless 全套（`--seats all --ops-drill --fault-drill` + `inspect.ts`）？触发方式偏好「仅手动 `workflow_dispatch` + 周频」还是「加窄 `paths` 推更新自动触发」？
3. **GHCR（`ghcr.io`）与 ARM64 镜像**：是否愿意在当前 Public 仓库下启用 GHCR 存放公开测试镜像与 Buildx 远程缓存（同时加 `ubuntu-24.04-arm` 原生构建），还是暂时只用 runner 本地构建不发镜像到 GHCR？
4. **延伸探索优先级**：阶段 1 之外，下一步最优先关注哪一项——① `windows-latest` 补 Windows 路径验证；② `multi-browser` 多人真浏览器协同模拟；③ `.devcontainer` + Codespaces 一键云端试跑；还是先把阶段 1 立卡落地？
