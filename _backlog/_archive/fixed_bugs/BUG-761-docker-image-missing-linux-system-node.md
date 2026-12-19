---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-761：S4-local Linux 镜像缺失 linux-arm64 原生 system.node 导致全员 team-mode 自动启用跳过

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0；S4-local 镜像重建 `FLOCK_OK` 总验随组 E 执行)
>
> **留痕**：commit 5955144b

## 症状
在 macOS arm64 宿主构建的 `dsh-company-s4:local` Linux 容器镜像内，只存在宿主复制进去的 `darwin-arm64/bin/system.node`，缺失 `linux-arm64/bin/glibc/system.node`。6 个角色容器启动时调用原生 `flock` 全部报 `MODULE_NOT_FOUND`，宿主日志记录 `team-mode auto-enable skipped`。

## 运行面
`tooling` + `environment`（`tools/deploy/Dockerfile`）。

## 复现
```sh
sh -c 'DOCKER_CONFIG=/tmp/docker-empty-config DOCKER_HOST=unix://$HOME/.docker/run/docker.sock docker exec company-s4-ceo node --import tsx/esm -e "import { tryLockExclusive } from \"./vendor/dsh/native/system/packages/entry/src/flock.ts\"; import { openSync, closeSync } from \"node:fs\"; const fd = openSync(\"/tmp/fp-test\", \"w\"); tryLockExclusive(fd).then(() => console.log(\"FLOCK_OK\")).catch(e => console.log(\"FLOCK_ERR:\", e.code, e.message.split(\"\\n\")[0])).finally(() => closeSync(fd))"'
```
实跑输出：
```text
FLOCK_ERR: MODULE_NOT_FOUND Cannot find module '/app/vendor/dsh/native/system/packages/linux-arm64/bin/glibc/system.node'
```
6 容器 `company-host.log` 同现：
```text
ceo: {"ts":"2026-12-19T09:37:54.149Z","level":"warn","name":"company:team-mode","message":"company-pack: team-mode auto-enable skipped for preset=ceo (Cannot find module '/app/vendor/dsh/native/system/packages/linux-arm64/bin/glibc/system.node' Require stack: - /app/vendor/dsh/native/system/packages/entry/src/flock.ts)","workspace":"/data/workspace"}
(cfo / cmo / vp-eng / vp-sales / coo 全部同款报错)
```

## 根因与证据
- `tools/deploy/Dockerfile:10` 直接 `COPY vendor/dsh ./vendor/dsh`，把开发机 macOS 的 `darwin-arm64/bin/system.node` 带入 Linux 镜像（`.dockerignore` 未排除跨平台 `.node`）。
- `tools/deploy/Dockerfile:14` 执行 `pnpm --dir vendor/dsh install --frozen-lockfile --ignore-scripts`，跳过目标平台原生 addon 安装/编译，容器内 `/app/vendor/dsh/native/system/packages/linux-arm64/bin/glibc/` 目录不存在。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#10`（配置 / 组合）与 `#8`（运行环境 / 子进程）。
- 同类排查：6 个席位容器全部命中同一镜像缺陷，合并为一张卡；`cloud/` 部署亦复用同一镜像，上云（linux-amd64 或 linux-arm64）前必撞。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：在 `tools/deploy/Dockerfile` 中按目标平台确保安装/构建 `vendor/dsh` 的原生系统包（或去掉 `--ignore-scripts` 并仅对必要原生依赖放开，注意不改 `vendor/dsh/` 源码），同时在 `.dockerignore` 排除宿主已生成的 `*.node` 二进制。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（部署镜像构建缺陷；但需核对容器依赖安全边界）。

## 已修判定
- `pnpm test tests/tools/deploy-assets.spec.ts` 绿灯（断言 `.dockerignore` 排除 `*.node`/预编译 `bin/` 且 `Dockerfile` 构建目标平台原生 addon，修复前红、修复后绿）；
- 重建 `dsh-company-s4:local` 后，上述 `tryLockExclusive` 复现命令输出 `FLOCK_OK`；
- 6 个容器 `company-host.log` 中均无 `team-mode auto-enable skipped` 与 `Cannot find module '.../system.node'`。

## 修复证据

- 改动面：`.dockerignore`、`tools/deploy/Dockerfile`、`tests/tools/deploy-assets.spec.ts`
- 红：新增 `.dockerignore`/`Dockerfile` 原生构建断言后运行 `pnpm test tests/tools/deploy-assets.spec.ts` → 1 failed / 5 passed（缺少 `vendor/dsh/native/system/packages/*/bin/` 排除）
- 绿：排除宿主预编译 `bin/` 并调用 `build.ts --host-addon-only` 后运行 `pnpm test tests/tools/deploy-assets.spec.ts` → 6 passed
- 提交：commit 5955144b
