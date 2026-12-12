# Agent Note: release lane 本地构建后写回 client 构建指纹

Status: implemented

> Owns: `checks/lanes/release.entry.ts`
> Pin: `tests/repo/release/release-lane-fingerprint.spec.ts`
> Supersedes: 无

## 问题

`release.entry` 的本地分支为了「来自当前源码的新鲜构建」先 `rmSync(lib/)`，再 tsc/tsdown 构建；但它不写 `lib/.build-fingerprint`。跑完 `release-smoke: ALL PASS` 后，`client-load` / `ui-scene` 立即报「pack client 产物没有构建指纹」，必须手工 `build-client` 才能继续。release 车道的绿把 dev 树留在了不可跑真页面车道的状态。

## 决定

本地构建（`PROVIDED_TARBALL === undefined`）在 tsc/tsdown 之后调用 `writeClientBuildFingerprint(ROOT)`，把 `.build-fingerprint` 写回；`--tarball` 分支不碰 lib，保持原样。指纹算法仍归 `tools/lib/core/client-bundle.ts`，不复制。

## 备选方案

- **改调 `tools/dev/build-client.ts`**：会重复 tsc/tsdown 一次，release 车道变慢；不选。
- **只写文档提醒「跑完 release.entry 再跑 build-client」**：顺序陷阱仍靠人记；不选。
- **在 rm 之前写指纹**：源码/产物已变，指纹必然过期；不选。

## 后果

- 买到：本地 release lane 之后 `client-load` / `ui-scene` 直接可跑；release 绿不再制造假红。
- 付出：本地构建分支多一次源码指纹计算（目录级），可忽略；`--tarball` 发布链完全不变。
- 未覆盖：`release.entry` 仍不构建 Chromium；真页面车道的前置仍是 `playwright install`。

## 验证

- `tests/repo/release/release-lane-fingerprint.spec.ts`：源序钉住 tsdown → `writeClientBuildFingerprint(ROOT)` → `clientBundleProblem(ROOT)` 自检；删任一步红。
- `tests/tools/client-bundle.spec.ts`：指纹缺失/stale/写入三态；`writeClientBuildFingerprint` 是唯一写点。
- 序列：`tsx checks/lanes/release.entry.ts` → `tsx checks/lanes/client-load.entry.ts` / `ui-scene --isolated`；指纹在场则不报「先构建」。
- `pnpm verify` 的 `script-status` / `script-triggers`：release lane 头注仍自述状态与触发。
