---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-815：`Dockerfile` 从未构建 `vendor/dsh` 产物与前端静态包，干净 clone 构建必败

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审 R3，0 blockers）
>
> **留痕**：Note [2026-12-20-deploy-tls-rotation-and-backup-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md) ｜ `commit 92a42ac70741dcbfbf8cad5f867925dbc7708abd`（独立盲审 R3 `BLOCKERS: 0`；已完成本机 Docker 干净镜像构建、容器内 `setup.ts --check` 与席位容器 Web UI 首屏 HTTP 200 实测）

## 症状
在干净 clone 或云主机上按文档执行 `docker compose ... up -d --build` 构建镜像时必然失败：
1. `tools/deploy/Dockerfile` 只编译了 native host addon，从未构建 `vendor/dsh` 的包 `lib/` 类型/运行产物和 Web 前端构建产物；
2. `packages/company-pack/tsconfig.host.json` 与 `tsconfig.client.json` 显式清空 `"paths": {}` 以消费构建后的 `.d.ts` 与前端构建环境文件，因此 `RUN pnpm exec tsc -b packages/company-pack` 必然报 TS2307 模块找不到；
3. 即使绕过 `tsc`，镜像内也缺少 `apps/web/dist/index.html`，6 个席位容器启动后均无法提供 Web UI。
维护者暖机之所以没暴露，是因为 `.dockerignore` 未排除 `vendor/dsh` 下的 gitignored `lib/` 与 `apps/web/dist/`，构建时偷偷把宿主机残留产物 COPY 进了镜像。

## 运行面
`release` / `deploy`（`tools/deploy/Dockerfile`、`.dockerignore` 与 `packages/company-pack/tsconfig.{host,client}.json`）。

## 复现
静态核对（源码实证，未在本轮拉起干净容器构建复跑）：
```sh
cat tools/deploy/Dockerfile
cat .dockerignore
rg -n "paths" packages/company-pack/tsconfig.host.json packages/company-pack/tsconfig.client.json
rg -n "apps/web/dist" vendor/dsh/.gitignore vendor/dsh/packages/bundle/web-app/src/index.ts
```
核对结果：`Dockerfile:7-16` 只有 `build.ts --host-addon-only` 与 `tsc -b packages/company-pack`，完全缺失 `vendor/dsh` 构建步骤；`.dockerignore:1-17` 只排除了 native addon 二进制，未排除已忽略的 JS 构建产物目录。

## 根因与证据
- `tools/deploy/Dockerfile:7-16`：缺失 `pnpm --dir vendor/dsh run build:artifacts` / `build:web`（以 `vendor/dsh/package.json` 真实脚本名为准）。
- `.dockerignore:1-17`：未排除 `vendor/dsh` 内 gitignored 的构建目录与前端静态包，掩盖暖机依赖。
- `packages/company-pack/tsconfig.host.json:11-13` 与 `tsconfig.client.json:11-12`：清空 `"paths": {}` 强依赖 `vendor/dsh` 已构建产物。
- `vendor/dsh/.gitignore:40`（忽略 `apps/web/dist/`）与 `vendor/dsh/packages/bundle/web-app/src/index.ts:122-129`（运行时强依赖该前端入口）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#3`（构建产物/入口形态）与 `#10`（部署组合）。
- 同类排查：现有 `tests/tools/deploy-assets.spec.ts:104-114` 仅字符串断言存在 `build.ts --host-addon-only`，未从干净 `vendor/dsh` 验证容器构建步骤完整。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在 `Dockerfile` 中按 `vendor/dsh` 真实构建脚本补齐产物与 Web 前端构建步骤（并考虑多阶段构建控制镜像体积），并在 `.dockerignore` 排除宿主机已构建产物目录防止暖机“偷渡”掩盖缺陷；不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（S4-Cloud / 干净主机镜像构建 100% 失败）。

## 已修判定
- 排除宿主机 `vendor/dsh` 构建残留后，执行 `docker build -f tools/deploy/Dockerfile .` 成功通过；
- 镜像内包含前端入口文件且 `tsc -b` 与 `tsdown` 零错误，席位容器可正常响应 Web UI 首屏。

## 修复证据
- 改动面：`tools/deploy/Dockerfile`、`.dockerignore`、`tools/dev/setup.ts`、`tools/lib/release/vendor-artifacts.ts`
- 红：还原旧版 `Dockerfile` / `.dockerignore` / `vendor-artifacts.ts` 后，静态与产物预检断言红（`pnpm test tests/tools/deploy-assets.spec.ts tests/tools/vendor-artifacts.spec.ts` 失败）。
- 绿：接回修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts tests/tools/vendor-artifacts.spec.ts` 通过，且本机 Docker 实跑 `docker build --progress=plain -f tools/deploy/Dockerfile -t dsh-company-s4:bug815-check .` 退出 0（`vendor/dsh` `build:artifacts` 8/8 PASS + `setup.ts --step pack && --check` 473 包 / 3186 项齐全，含 `linux-arm64/bin/glibc/system.node` 与 `apps/web/dist/index.html`）；临时席位容器实测认证跳转 `303` 后 Web UI 首屏返回 HTTP `200`（`<title>DSH 梦之队</title>`）。
- 提交：commit 92a42ac70741dcbfbf8cad5f867925dbc7708abd
