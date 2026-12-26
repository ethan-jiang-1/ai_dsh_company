---
topic: Repo Owner 终裁与 GitHub Actions/Docker/Codespaces 业界最佳实践对照
intent: 综合 2025–2026 业界最佳实践与本仓 Public 仓库及四层验证阶梯上下文，对占位形态、sim-deploy 工作流、GHCR 滚动缓存、ARM64 与延伸方向做出明确的 Owner 拍板
---

# Repo Owner 终裁与业界 Best Practice 对照（2026-12-26）

> **来源口径**：§1 业界 Best Practice 均为 **2026-12-26 对 2025–2026 行业实践与 GitHub / Docker / Dev Container 官方文档的检索摘要**；§2 结合本仓 `PUBLIC` 属性、[`tools/sim/README.md`](../../../../tools/sim/README.md) 现行 `L0 → L3` 四层阶梯与前一份调研材料 [2026-12-26-sim-targets-and-github-resources.md](2026-12-26-sim-targets-and-github-resources.md) 作出 Owner 最终拍板。本轮仅完成定性沉淀，不改代码、不立 issue、不提交推送。

---

## 1. 业界 Best Practice 摘录（2025–2026）

### BP-1：Docker Buildx `type=registry`（GHCR 专用滚动 tag） vs `type=gha`（10 GB 缓存陷阱）

- **静默淘汰陷阱**：多阶段复杂镜像开启 `type=gha,mode=max`（缓存全部中间编译层）极易触及每仓默认 **10 GB** 缓存上限。越限后 GitHub Actions 触发**无报错的静默 LRU 淘汰**——缓存命中率突然归零，并会连带挤出同仓其他工作流缓存（在本仓即 [`ci.yml`](../../../../.github/workflows/ci.yml) 的 `vendor-full-v3`）。
- **最佳实践**：Public 仓库改用 `type=registry`，指向**独立专用滚动缓存 tag**（如 `ghcr.io/<owner>/<repo>/s4-sim-cache:buildcache-amd64`）。切忌与业务镜像混 tag，也不要按每个 commit SHA 堆历史版本——单个滚动 tag 持续覆盖，可避免 `actions/delete-package-versions` 误删活跃 layer blob 造成冷建雪崩。
- **Fork PR 只读兼容**：公开 registry cache 允许所有分支及外部 fork PR 通过 `cache-from: type=registry,...` 拉取缓存并用 `load: true` 灌入本地 Docker daemon 跑测试；`cache-to` 仅在 `github.event_name != 'pull_request'`（即 `push` / `workflow_dispatch` / `schedule`）写入，最小权限且绝不碰 `pull_request_target`。

### BP-2：原生 ARM64（`ubuntu-24.04-arm`） vs QEMU user-mode 模拟

- QEMU user-mode 模拟通常比原生慢 **5–20×**，且在编译含原生 C/系统组件的镜像（本仓即 `system.node` 与 `landlock-run`）时更容易遭遇段错误或隐晦编译器问题。
- **最佳实践**：Public 仓库直接采用免费原生 `ubuntu-24.04-arm` 与 `ubuntu-24.04`（x64）独立 runner 并行或分频构建，并用独立架构缓存 tag（`:buildcache-amd64` / `:buildcache-arm64`）隔离，彻底告别 QEMU。

### BP-3：Docker Compose 多容器集成测试 + Playwright 浏览器测试

- **Host 原生 Playwright + Compose 端口映射**：优先在 runner 宿主原生运行 Playwright 直连 `127.0.0.1:<port>`，避免把 Playwright 塞进容器里折腾报表文件权限与 `--ipc=host` / `/dev/shm` 问题。
- **资源与清理纪律**：
  - CI 显式限制 Playwright `workers`（如 `1–2`），防止 16 GB runner 上多容器栈叠加多浏览器并发 OOM；
  - 工作流开头执行 `df -h /` 观察磁盘水位；
  - 结束步骤加 `if: always()` 执行 `down -v --remove-orphans`，彻底释放卷与网络；
  - 失败时仅保留脱敏日志/诊断产物。
- **Public 仓安全底线**：workflow 顶层锁定 `permissions: contents: read`（仅写缓存的 job 窄授权 `packages: write`），固定基础镜像小版本与 Action 版本，绝不向 fork PR 暴露密钥。

### BP-4：GitHub Codespaces（DooD vs DinD）

- 官方与社区优先推荐 **Docker-outside-of-Docker（DooD）**：`ghcr.io/devcontainers/features/docker-outside-of-docker:1`（共享宿主镜像缓存、启动快），并显式声明 `hostRequirements: { cpus: 4, memory: "16gb", storage: "32gb" }`；相比 DinD 更省开销，但要注意宿主机 bind-mount 路径映射细节。
- 个人 Free 账户包含 15 GB 存储，**停机仍持续计存储费**，必须有明确用完即删纪律。

---

## 2. Owner 终裁矩阵（对齐 `L0 → L3` 四层验证阶梯）

当前 [`tools/sim/README.md`](../../../../tools/sim/README.md) 已呈现四层验证阶梯（`L0` keyless → `L1` 单构建容器冒烟 → `L2` 隔离多容器模拟 → `L3` 人工 / 云端）。基于上述业界最佳实践，Owner 作出以下 4 项最终裁决：

### 裁决 1：占位策略（用户已定调「要占位，提醒你、提醒我」）→ **选定方案 P1 双面互锁**

- **做什么**：
  1. 在 [`tools/lib/dev/deploy-sim.ts`](../../../../tools/lib/dev/deploy-sim.ts) 建立**单一事实源** `SIM_TARGETS`（每项含 `id`、`status: 'supported' | 'planned' | 'unsupported'`、`summary`、`reason`、`unblockRef`），并支持 `--target <id>`（默认 `local-docker`）。传任意非 `supported` 目标时 **fail-fast 打印明确理由与解封指针并以非零码退出**；`--help` 直接渲染该表。
  2. 在 [`tools/sim/README.md`](../../../../tools/sim/README.md) 落地「横向模拟主题（6 域）+ 纵向运行载体（6 target）」两张占位表。
  3. 在 [`tests/tools/deploy-sim.spec.ts`](../../../../tests/tools/deploy-sim.spec.ts) 增加 **doc-as-test 互锁单测**（校验 README 占位表与 `SIM_TARGETS` 双向一致、每个非 `supported` target 传参均 fail-fast 且报错非空），避免文档与代码漂移。
- **不做什么**：绝不为暂不支持目标预建空 `.ts` 入口或空目录（零死脚本、零 `script-triggers` 与覆盖率债务）。

### 裁决 2：GitHub Actions 接入 → **新建独立 L2 工作流 `.github/workflows/sim-deploy.yml`**

- **为什么不改现有 [`docker-smoke.yml`](../../../../.github/workflows/docker-smoke.yml)**：`docker-smoke.yml` 专职 **L1 单构建容器冒烟**且受 [`tests/tools/docker-verify.spec.ts`](../../../../tests/tools/docker-verify.spec.ts) 合同锁死；新工作流专职 **L2 隔离多容器模拟**，职责分层清晰。
- **执行链路（纯 keyless，零 API 费、零密钥暴露）**：
  1. `df -h /` 磁盘诊断（必要时按需清理 runner 预装无用 SDK）；
  2. Buildx + GHCR 滚动缓存构建并 `load: true` 标记为 `dsh-company-s4:local`；
  3. `pnpm exec tsx tools/deploy/prepare-env.ts --force` 生成临时随机 token env；
  4. `pnpm deploy:sim --seats all --ops-drill --fault-drill --nonce ci-${{ github.run_id }} --manifest runtime/tmp/ci-manifest.json`（全 6 席 7 容器、0 卷冷启、隐私金丝雀、401/403/409、重启/备份/恢复/热轮换、离线排队自愈）；
  5. `pnpm exec tsx tools/sim/deploy/inspect.ts --manifest runtime/tmp/ci-manifest.json` 输出脱敏摘要至 `$GITHUB_STEP_SUMMARY`；
  6. `if: always()` 执行 `pnpm deploy:sim --cleanup runtime/tmp/ci-manifest.json` 彻底拆除卷与网络；失败仅上传脱敏后的 manifest 与摘要，**严禁上传** `.env`、backup `.tgz` 或含 `/?token=` 的原始容器日志。
- **触发策略**：`workflow_dispatch`（带可选 `seats` / `include_arm64` / `no_cache` 输入）+ **每周一 `04:00 UTC`** 定时（错开 `fresh-clone` 03:00 与 `docker-smoke` 03:30）+ **极窄 `push` / `pull_request` `paths` 过滤**（仅容器/Hub/多节点协作/`tools/sim/deploy/`/`vendor/dsh`/workflow 本身变动触发；改业务 UI、文档、persona 零噪音）。
- **明确不做**：push/PR 不跑 `--live-llm`（避免模型费用、概率波动与 Public 仓密钥复杂度）。

### 裁决 3：缓存与多架构 → **GHCR 专用滚动缓存 tag + 周频原生 `ubuntu-24.04-arm`，不发业务镜像、不用 QEMU**

- 使用 `ghcr.io/ethan-jiang-1/ai_dsh_company/s4-sim-cache:buildcache-amd64` 与 `:buildcache-arm64` 承载 Buildx `type=registry,mode=max` 缓存，彻底隔离保护 [`ci.yml`](../../../../.github/workflows/ci.yml) 的 10 GB `actions/cache`；fork PR 仅 `cache-from` 只读，`cache-to` 仅在非 `pull_request` 事件写入。
- **暂不公开发布业务运行镜像**：CI 用 `load: true` 测完即毁，防止外部用户误拉开发期镜像用于生产；待 S4-cloud 正式发布阶段再设计带版本号的多架构发布镜像。
- **ARM64 节奏**：日常 `push`/`PR` 仅跑 `ubuntu-latest`（x64）；每周 `schedule` 与手动勾选 `include_arm64` 时并发跑 `ubuntu-24.04-arm` 原生构建与验证，零 QEMU。

### 裁决 4：延伸方向排序与克制边界

| 优先级 | 议题 | 裁决理由 |
|---|---|---|
| **P0（阶段 1 — 立即可立卡）** | 占位双面互锁（P1）+ 独立 L2 `sim-deploy.yml` + GHCR 滚动缓存 + 周频 ARM64 | 最高 ROI、零外部依赖、直接把 `github-actions-linux` 从 `planned` 升格为 `supported` |
| **P1（阶段 2 — 下一独立议题）** | 在 `tools/sim/` 下新增 `multi-browser` 主题（Host 原生 Playwright + Compose 3 容器，限制 `workers: 1–2`） | 直接填补 [`docs/testing.md`](../../../../docs/testing.md) §5 明示的「未覆盖：多人 UX」 |
| **P2（阶段 3 — 轻量按需）** | `windows-latest` 极薄路径单测子集（仅测 `..\` / UNC / 大小写纯逻辑） | 最小成本回应 [triggers.md](../../../triggers.md) 的 BUG-180 触发器；绝不在 Windows 上编 `vendor/dsh` 全家桶 |
| **明确暂不做（严格留占位）** | Codespaces (`.devcontainer`)、`network-chaos`（`tc netem`）、`local-vm`（`/dev/kvm`）、`cloud-ssh`、`k8s` | Codespaces 主力不在云端且有 DooD 挂载摩擦与停机计费；chaos/KVM 暂无真实回归压力；`cloud-ssh` 等 S4-cloud 5 项外部输入；`k8s` 与单机 `node:sqlite` Hub 架构非目标 |

---

## 3. 阶段 1 建议实施切片（供拍板后升格 issue）

若批准按阶段 1 落地，建议拆成 3 个原子切片执行（**前置提醒**：当前工作区另有并行未提交修改涉及 `tools/sim/README.md`、`tools/sim/deploy/run.ts` 与 `tools/lib/dev/deploy-sim.ts`，须待其收口或确认无冲突后再改代码）：

1. **切片 A — 占位双面互锁（P1）**：`deploy-sim.ts` 加 `SIM_TARGETS` 与 `--target` fail-fast → `tools/sim/README.md` 落两轴占位表 → `deploy-sim.spec.ts` 补 doc-as-test 互锁与负例。
2. **切片 B — 独立 L2 工作流**：新增 `.github/workflows/sim-deploy.yml`（窄 `paths` + 周频 `04:00 UTC` + 手动、顶层 `contents: read`、GHCR 滚动缓存 tag、周频 ARM64、`df -h /`、`if: always()` `--cleanup`、仅脱敏摘要），并补合同单测锁死安全/触发/防泄密不变量。
3. **切片 C — 远端首跑闭环**：推送后实跑一次 `sim-deploy.yml`（验证 GHCR 缓存读写、磁盘余量与 7 容器全绿），核验通过后把 `github-actions-linux` 状态升格为 `supported`。
