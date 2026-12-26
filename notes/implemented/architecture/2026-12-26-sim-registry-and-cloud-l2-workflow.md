# Agent Note: tools/sim 双轴占位注册表与独立 L2 云端工作流

Status: implemented

> Owns: `tools/lib/sim/registry.ts`
> Pin: `tests/tools/sim-registry.spec.ts`
> Supersedes: 无

## 问题

`tools/sim/` 落地隔离多容器模拟栈（`tools/sim/deploy/`）后，暴露出三类长期演进与跨环境验证缺口（调研出处：`research:sim-matrix-and-github-resources`）：

1. **未来域与不支持载体缺少机械边界**：除本地 Docker 外，`multi-browser`、`platform`、`network-chaos`、`cloud-tls`、`scale-ha` 以及 `local-vm`、`cloud-ssh`、`codespace`、`k8s` 若无统一显式占位，后续人和 Agent 既容易遗忘未覆盖轴，又容易误把暂不支持项当作可用或盲目预建空壳脚本。
2. **L1 与 L2 云端验证混压的风险**：既有 `.github/workflows/docker-smoke.yml` 受合同单测锁定专职 L1 单构建冒烟，未覆盖全 6 席 7 容器 0 卷冷启、隐私金丝雀、401/403/409、运维与故障演练；且每次冷建耗时较长、未测原生 `linux/arm64`。
3. **Public 仓缓存挤占与安全红线**：多阶段镜像若直接用 `type=gha,mode=max`，极易触及每仓 10 GB `actions/cache` 上限并静默 LRU 挤出 `ci.yml` 的 `vendor-full-v3`；同时 Public 仓库必须隔离 fork PR 写权限与敏感诊断文件上传。

## 决定

1. **建立专区级单源 keyless 注册表 `tools/lib/sim/registry.ts`**：
   - 集中定义 `SIM_TOPICS`（6 域）与 `SIM_TARGETS`（6 载体）的状态枚举（`supported` / `planned` / `suspended` / `unsupported`）、摘要、解封条件与文档指针，不预建任何空目录或空 `.ts` 壳。
   - 复用 `tools/lib/core/repo-markdown.ts` 的 `sectionBody` / `splitGfmTableCells` 解析 `tools/sim/README.md` 两轴矩阵表格，由 `tests/tools/sim-registry.spec.ts` 做 doc-as-test 双向互锁。
   - 在 `tools/lib/dev/deploy-sim.ts` 与 `tools/sim/deploy/run.ts` 接入 `--target <id>`（默认 `local-docker`）与 `--list-targets`；传占位目标或在非 GitHub Actions 环境传 `github-actions` 时，在读 `.env` 之前 fail-fast 打印原因与解封指针。
2. **新建独立 L2 云端工作流 `.github/workflows/sim-deploy.yml`**：
   - 保持 `.github/workflows/docker-smoke.yml`（L1）与 `.github/workflows/ci.yml`（macOS 宿主单一认证）职责不变；新工作流专职 L2 keyless 多容器模拟（`prepare-env.ts --force` → `pnpm deploy:sim --target github-actions` → `inspect.ts` 写入 `$GITHUB_STEP_SUMMARY` → `if: always()` `--cleanup` 与删临时 env）。
   - 触发策略：100% 显式按需——仅 `workflow_dispatch`（`seats` / `include_arm64` / `no_cache`）或极窄 `push.paths` 且提交消息显式含 `[sim-deploy]` / `[sim-arm64]` 时运行；常规 push / PR / `schedule` 零重型触发，严禁 `pull_request_target`、禁用宿主 `pnpm test` 与 `--live-llm`。
   - 缓存与多架构：使用 GHCR 专用滚动 tag 缓存（`type=registry,ref=ghcr.io/<repo>/s4-sim-cache:buildcache-<arch>`，`load: true`，`push: false`），禁止 `type=gha`；`cache-to` 仍对 `pull_request` 事件保持防御性关闭。显式 `[sim-deploy]` 或默认 `workflow_dispatch` 仅跑 `ubuntu-latest`（x64），勾选 `include_arm64` 或提交含 `[sim-arm64]` 时并发跑原生 `ubuntu-24.04-arm`（零 QEMU）。
   - 脱敏与防注入：所有 `inputs.*` / `matrix.*` 经 `env:` 透传进 `run:`，日志经 `sed` 脱敏 `token=`，失败 `upload-artifact@v4` 严格限定 `runtime/reports/sim-deploy`。
3. **演进归位约定**：`tools/lib/sim/` 承接专区级 keyless 纯逻辑（既有 `deploy-sim.ts` 与 `pev-audit.ts` 暂留 `tools/lib/dev/`，待模拟纯逻辑模块 ≥ 3 个时整体归拢）；跨主题共享有副作用驱动（如阶段 2 `multi-browser` 复用的隔离栈启停）届时下沉 `tools/drivers/`。

## 备选方案

- **为暂不支持的主题/载体预建空 `.ts` 入口文件**：会污染 `checks/INDEX.generated.md`、`script-triggers`、`entry-import-graph` 与覆盖率棘轮，故否，改用单源注册表 + README 矩阵 + CLI `--target` fail-fast + doc-as-test 互锁。
- **扩展 `.github/workflows/docker-smoke.yml` 兼跑 L2**：会混杂 L1/L2 职责并破坏 `tests/tools/docker-verify.spec.ts` 既有合同，故否。
- **使用 `type=gha,mode=max` 缓存多阶段 Docker 层**：容易突破每仓 10 GB 缓存上限并静默 LRU 淘汰 `ci.yml` 的 `vendor-full-v3`，故弃，改用 GHCR 专用滚动缓存 tag。
- **用 QEMU 在 x64 runner 模拟 ARM64 或在 PR 上跑 `--live-llm`**：QEMU 构建慢且易在原生插件编译出错，PR 跑真模型有成本/波动与密钥风险；故采用按需原生 `ubuntu-24.04-arm` 且 CI 保持纯 keyless。
- **同步引入 Codespaces `.devcontainer`、KVM `local-vm`、`tc netem` chaos 或 `pnpm sim` 总分发壳**：当前无真实需求或与既有架构边界冲突，过度提前抽象，留显式占位。

## 后果

- **买到**：`tools/sim/` 的支持/规划/挂起/不支持边界同时对人类（README + `--list-targets`）与 Agent（fail-fast + doc-as-test）机械可见且永不漂移；L2 多容器模拟与 L1 单构建冒烟及宿主 CI 彻底分层；GHCR 滚动缓存保护 `ci.yml` 缓存池并支持原生 ARM64 验证。
- **付出**：新增 `tools/lib/sim/registry.ts`、`.github/workflows/sim-deploy.yml` 与 `tests/tools/sim-registry.spec.ts`；在 `asset-lanes.ts` 将 `tests/tools/sim-registry.spec.ts`（及 `docker-verify.spec.ts`）接入 `tools/sim/` 与 `.github/` 路由。
- **待远端首跑确认**：`ubuntu-latest` 上 `load: true` + 7 容器 + `--ops-drill` 的真实磁盘余量、GHCR 滚动缓存读写耗时与包公开可见性、以及 `ubuntu-24.04-arm` 原生构建 `system.node`/`landlock-run` 的耗时，均须在首次推送触发 `.github/workflows/sim-deploy.yml` 后实测核验（本 Note 不预判云端实跑已绿）。

## 验证

- [sim-registry.spec.ts](../../../tests/tools/sim-registry.spec.ts)：钉住 `SIM_TOPICS`/`SIM_TARGETS` 唯一性与非空字段、`parseSimTarget` 未知目标拒收、`resolveDeploySimTargetExecution` 全分支（含非 CI 拒跑 `github-actions`）、`tools/sim/README.md` 双向 doc-as-test 互锁，以及 `.github/workflows/sim-deploy.yml` 权限/窄路径/原生 ARM64/GHCR 只读隔离/禁 `type=gha`/零 shell 插值/清理与脱敏上传合同（任一偏移或漂移即红）。
- [deploy-sim.spec.ts](../../../tests/tools/deploy-sim.spec.ts)：覆盖 `--target` 与 `--list-targets` 参数解析及互斥 fail-closed。
- [deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)：真子进程核验 `tools/sim/deploy/run.ts` 的 `--list-targets`、`--target local-vm` fail-fast 与本地 `--target github-actions` 拒跑指引。
- [layering.spec.ts](../../../tests/repo/structure/layering.spec.ts)、[runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts) 与 [asset-lanes.spec.ts](../../../tests/repo/budget/asset-lanes.spec.ts)：核验 `tools/lib/sim/registry.ts` 严格 keyless、新 workflow 只使用已登记 `runtime/` 槽位与路由一致。
