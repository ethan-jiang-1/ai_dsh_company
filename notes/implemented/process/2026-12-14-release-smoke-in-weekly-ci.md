# Agent Note: 周 CI 用 HEAD tarball 跑 release-smoke

Status: implemented

> Owns: `docs/contracts/release.md#版本纪律`
> Pin: 无 — 代价（workflow 接线只在 GitHub runner 冷树可观察；本地可跑同一 lane，但不能替代 workflow 执行）
> Supersedes: 无

## 问题

`release-smoke` 是四底线里的“装得上”证据：同一份 `_dist` tarball 装进干净 profile、首启、卸载重装。它只在本地发版 `pnpm release --verify` 时跑，周 CI 的 `setup-macos` 有真挂载/真页面，却没有这条安装线；`_dist/release-manifest.json` 的安装证据会停在旧 commit，接手者容易把旧 manifest 当 HEAD 可用。

## 决定

在 `setup-macos` 的 `export-dist` 之后增加 release-smoke：用同一份 `_dist` tarball，显式 `--tarball` + `--expect-sha` 装进干净 profile。CI 只负责 HEAD 的安装证据，不发布、不改 `_dist`；`release --verify` 仍是发版门，CI 不替代它。

## 备选方案

- **只靠本地 `release --verify`。** 否。周 CI 不跑发版门，安装路径回归可以静默数周；`_dist` 的旧 manifest 还会给出假绿。
- **让周 CI 跑完整 `release --verify`。** 否。它包含 coverage/company-entry/client 等重复面，且需要 staged 索引契约；release-smoke 只补“装得上”这一条底线。
- **不传 `--tarball`，让 lane 现场 build+pack。** 否。那是源码打包，不是 `_dist` 同一份交付字节；安装形状会少验一层。

## 后果

付出：周 CI 多一次干净 profile 安装与首启（分钟级），并让 `export-dist` 成为 release-smoke 的隐式前置。买到：每个 HEAD 都有 tarball 安装/首启/卸载证据，不再依赖旧 manifest 的口头绿。

## 验证

本地红形态：`pnpm exec tsx checks/lanes/release.entry.ts --tarball <非当前 sha 的 tgz> --expect-sha <wrong>` → `--tarball sha256 ... ≠ --expect-sha ...`，安装前即退出；绿形态：同命令指向 `_dist` 当前 tarball 与 sidecar sha。CI 接线本身只由 workflow 冷树观察；本地不冒充 workflow 执行。
