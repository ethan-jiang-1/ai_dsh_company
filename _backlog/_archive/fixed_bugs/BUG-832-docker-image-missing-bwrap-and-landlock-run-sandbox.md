---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-832：Linux S4 Docker 镜像缺少 `bwrap` 与 `landlock-run` 沙箱后端且 `verify-docker` 假绿

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
S4 Linux Docker 镜像（`tools/deploy/Dockerfile`）既未安装 `bwrap`，也未构建或打包 `landlock-run`（`vendor/dsh/native/system/packages/linux-{arm64,x64}/bin/landlock-run`）。在 S4-local / S4-cloud 生产容器内，6 个席位的默认受限 `bash` 工具调用（`workspace-write` 或 `read-only`）全部 fail-closed 报 `SANDBOX_UNAVAILABLE`，而 `setup --check`、`vendor-artifacts.ts` 与 `verify-docker.ts` 均报告通过（假绿）。

## 运行面
`release` / `deploy`（Linux 容器运行时、`tools/deploy/Dockerfile`、`.dockerignore`、`tools/lib/release/vendor-artifacts.ts`、`tools/deploy/verify-docker.ts`）。

## 复现
构建镜像后执行：
```sh
docker run --rm --entrypoint sh dsh-company-s4:local -c 'command -v bwrap; find /app/vendor/dsh/native/system/packages -name landlock-run'
```
两条命令均无输出且以非 0 退出；启动任意席位执行受限 `bash` 时，`vendor/dsh/packages/sandbox/sandbox-local/src/index.ts:180` 按 `linux: ['bwrap', 'landlock']` 探测双双失败，返回 `'unavailable'` 并拒绝执行（`SANDBOX_UNAVAILABLE`）。

## 根因与证据
- `tools/deploy/Dockerfile`（L2,22,27）：基础镜像 `node:24.23.0-bookworm` 未安装 `bubblewrap` 或 `musl-gcc`，仅运行 `setup.ts --step vendor-runtime` 与 `--step pack && --check`。
- `.dockerignore:16`：排除了预置的 `vendor/dsh/native/system/packages/linux-*/bin/landlock-run` 二进制。
- `vendor/dsh/native/system/scripts/build.ts:44`：`--host-addon-only` 分支跳过非 `node-api` 或 `libc` 不匹配的产物，因此不编译 `landlock-run`。
- `tools/lib/release/vendor-artifacts.ts:151-161`：`checkPrebuildAddon` 仅用 `hasNodeAddonRecursive(binDir)` 检查 `*.node`，未解析 `prebuilds.json` 中的 `bin/landlock-run` 与目标 `libc`。
- `tools/deploy/verify-docker.ts:242`：仅校验 `find /app/vendor/dsh/native/system/packages -name system.node` 非空，未探测 `bwrap`/`landlock-run` 或真实受限 `bash` 执行。
- `vendor/dsh/packages/sandbox/sandbox-local/src/index.ts`（L180,598-606）：Linux 默认按 `['bwrap', 'landlock']` 探测沙箱后端，全缺即 fail-closed。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（子进程 / 沙箱）、`#10`（配置 / 组合）与 `#12`（生成物 / 门禁契约）。
- 同类排查：`BUG-761` 与 `BUG-815` 仅补齐了 `flock` 用的 `system.node` 构建与存在性检查，未覆盖 `landlock-run`/`bwrap`；`vendor-artifacts.ts` 与 `verify-docker.ts` 均属同一“只查 `*.node` 导致假绿”盲区。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：在 `tools/deploy/Dockerfile` 中安装可用沙箱后端（如 `bubblewrap` 或按上游受控构建链路带上 `landlock-run`），调整 `.dockerignore` 对合法随包沙箱二进制的排除；扩展 `vendor-artifacts.ts` 按 `prebuilds.json` 校验必要二进制；在 `verify-docker.ts` 增加 `bwrap`/`landlock-run` 及真实受限 `bash` 探活断言。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（S4 生产容器核心 `bash` 能力完全不可用且发布验证假绿）。

## 已修判定
- 在 Linux S4 容器内至少一个受控沙箱后端（`bwrap` 或 `landlock-run`）可用且真实受限 `bash` 探活通过；
- `verify-docker.ts` 与 `vendor-artifacts.ts` 在故意移除沙箱后端时必转红。

## 修复证据

- 改动面：`tools/deploy/Dockerfile`、`tools/deploy/verify-docker.ts`、`tools/lib/release/vendor-artifacts.ts`、`.dockerignore`
- 红：删除本轮修复/回归断言时，`pnpm test tests/tools/deploy-assets.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
