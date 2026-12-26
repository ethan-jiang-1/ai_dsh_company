# Agent Note: GitHub CI 全面收敛 Linux（ubuntu-latest）与本地 macOS 分工

Status: implemented

> Owns: `tests/repo/release/ci-cache-hygiene.spec.ts`
> Pin: `tests/repo/release/ci-cache-hygiene.spec.ts`
> Supersedes: 部分 notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md

## 问题

此前 [ci.yml](../../../.github/workflows/ci.yml)、[fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 与 [drift-eval.yml](../../../.github/workflows/drift-eval.yml) 均固定运行在 `macos-latest`。一方面 GitHub 托管 macOS runner 资源与并发较紧张；另一方面随着 `tools/deploy/Dockerfile` 与 [sim-deploy.yml](../../../.github/workflows/sim-deploy.yml) 已在 Linux 容器完成 `vendor/dsh` 全量构建、原生 `system.node`/`landlock-run` 编译与多容器沙箱验证，继续把远端全套宿主 CI 压在 `macos-latest` 已无必要。

同时切往 Linux 暴露出两处真实平台差异：
1. `vendor/dsh` 的 `build:artifacts` 调用 `build:native-system`（带 `--host-addon-only`），在 Linux 上只编译 `bin/glibc/system.node` 而跳过 `bin/landlock-run` 与 `bin/musl/system.node`，导致 `tools/dev/setup.ts --check`（校验 `linux-x64/prebuilds.json` 全量声明）失败；
2. [playwright.ts](../../../tools/drivers/playwright.ts) 的默认回退缓存路径硬编码 `~/Library/Caches/ms-playwright`，Linux 上应回退 `~/.cache/ms-playwright`。

## 决定

1. **本地开发与远端 CI 明确分工**：本地开发与 macOS 宿主真机验证留在 macOS；GitHub Actions 全部 5 条工作流统一运行在 Linux（`ubuntu-latest` / 按需原生 `ubuntu-24.04-arm`），不在云端使用 `macos-*` runner。
2. **迁移三份宿主工作流并补齐系统前置**：
   - [ci.yml](../../../.github/workflows/ci.yml)：`ci-macos` 改名 `ci-linux`（`runs-on: ubuntu-latest`），失败留档名同步为 `ci-linux-failure-*`；非 `docs_only` 时安装 `bubblewrap` 与 `musl-tools`；真浏览器车道安装 `fonts-noto-cjk` 并改用 `playwright install --with-deps chromium`。
   - [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml)：`install-verify`、`setup-linux`（原 `setup-macos`）与 `install-channel` 全迁 `ubuntu-latest`，分别补齐 `bubblewrap`/`musl-tools`/`fonts-noto-cjk` 与 `--with-deps`。
   - [drift-eval.yml](../../../.github/workflows/drift-eval.yml)：迁至 `ubuntu-latest` 并安装 `bubblewrap` 与 `musl-tools`。
   - [docker-smoke.yml](../../../.github/workflows/docker-smoke.yml) 与 [sim-deploy.yml](../../../.github/workflows/sim-deploy.yml) 仅同步注释分工说明，运行逻辑不变。
3. **补齐两处 Linux 可移植修复**：
   - [setup.ts](../../../tools/dev/setup.ts) 的 `vendorRuntime()` 在 `process.platform === 'linux'` 时追加执行完整 `native/system/scripts/build.ts`，一次产出 `landlock-run` + `glibc/system.node` + `musl/system.node`（不新增 `import`，保持 `Dockerfile` 预拷贝闭包不变）。
   - [playwright.ts](../../../tools/drivers/playwright.ts) 按平台选择默认回退缓存目录（`darwin` 用 `Library/Caches/ms-playwright`，其他用 `.cache/ms-playwright`）。
4. **机械锁防回退**：在 [ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts) 同时校验 `linux-x64` 与 `darwin-arm64` 的 `vendor-full-v3` 定深缓存覆盖，并断言全部 5 份 workflow 的 `runs-on` 均不得匹配 `macos`。

## 备选方案

- **继续保持 `ci.yml` 与 `fresh-clone.yml` 在 `macos-latest`**：消耗紧缺托管 macOS 配额，且与 Linux 容器生产运行面不对齐，故弃。
- **保留双 OS 矩阵（Linux + macOS 并行）**：显著增加前导耗时与 runner 消耗；本地开发机已承担 macOS 真机覆盖，云端保持单一 Linux 认证作业即可，故弃。
- **为 `setup.ts` 增加 `--skip-native-prebuild` 或放宽 `vendor-artifacts.ts` 预检**：会削弱 Linux 下 `landlock-run` 与 `musl` 产物缺失的 fail-closed 保证，故弃；直接在 Linux `vendorRuntime()` 编译全量 declared 二进制。

## 后果

- **买到**：GitHub 托管 macOS 资源消耗归零，云端 CI 与生产 Linux 运行环境一致且可复用更充裕的 `ubuntu-latest` 资源；`setup.ts --check` 在 Linux 上完整验证全部声明的原生二进制；跨平台静态卫生继续由 `tracked-portability` 与 `darwin-arm64` 缓存闭包单测守护。
- **付出与边界**：macOS 独有行为（如 Seatbelt `sandbox-exec`、macOS 桌面字形渲染差异）改由本地 macOS 开发环境验证，不再在 GitHub 云端自动重放；`ci.yml` / `fresh-clone.yml` / `drift-eval.yml` 非文档路径须承担一次轻量 `apt-get install`（`bubblewrap` / `musl-tools` / 按需 `fonts-noto-cjk`）。
- **重启条件**：仅当本地不再使用 macOS 验证宿主面、或出现仅 macOS 可复现且必须由云端门禁阻断的持续性回归时，方可通过新决策恢复 macOS CI 作业。

## 验证

- [ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts)：断言全部五份 workflow 不得使用 `macos` runner，同时校验 `linux-x64` 与 `darwin-arm64` 构建目标均被定深缓存路径闭环覆盖，以及 `setup-linux` 保持无缓存纯冷基准（任一 workflow 回退 `macos-latest` 或漏缓存目录即红）。
- [deploy-assets.spec.ts](../../../tests/tools/deploy-assets.spec.ts) 与 [cli-entry-smoke.test.ts](../../../tests/checks/cli-entry-smoke.test.ts)：确认 `setup.ts` 未新增本地 `import` 破坏 `Dockerfile` 预拷贝顺序，且 `--check` / `--check-types` 行为保持 fail-closed。
- 真实 `ubuntu-latest` `ci-linux` 运行：须实跑确认 `bubblewrap`/`musl-tools` 安装、Linux 全量 `native/system` 编译、`setup.ts --check`、全量静态检查与 `playwright install --with-deps chromium` 在干净 Linux runner 上闭环。
