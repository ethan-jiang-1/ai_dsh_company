# Agent Note: dev 启动器、release-smoke 与 export-dist 共用清洗后 tarball 打包面

Status: implemented

> Owns: `tools/release/shipped-shape.mjs#repackSanitizedTarball`
> Pin: `tests/repo/release/dev-install.spec.ts`
> Supersedes: 无

## 问题

此前只有 `tools/release/export-dist.mjs` 会对 `npm pack` 原始产物执行 `sanitizePackage`（清除 `scripts`、`workspace:*` `devDependencies` 与模板 `README.shipped.md` 并替换为 `README.md`）；`tools/dev/company.mjs` 与无 `--tarball` 的 `checks/lanes/release.entry.mjs` 直接安装未清洗原始包，导致 dev 与 `_dist` 产物出现条目数与 manifest 双形态差异；人工在 `packages/company-pack/` 执行 `npm pack` 也无提醒。

## 决定

1. **抽出单一清洗重打包入口**：在 `tools/release/shipped-shape.mjs` 导出 `repackSanitizedTarball`，统一完成解包、`sanitizePackage`、重打包与 `checkShippedPackage` 校验。
2. **三处消费者同源对齐**：`tools/release/export-dist.mjs`、`tools/dev/company.mjs` 与 `checks/lanes/release.entry.mjs`（现场构建分支）全部复用 `repackSanitizedTarball`，使 dev 安装副本与 `_dist` 发布包字节形状完全一致。
3. **裸 `npm pack` 显式告警**：`packages/company-pack/scripts/prepack-check.mjs` 在未设 `DSH_SANITIZED_PACK=1` 时向 stderr 提示原始包未清洗、正式交付须经 `pnpm release --prepare` 或 `export-dist.mjs`；上述三处清洗调用链传 `DSH_SANITIZED_PACK=1` 保持静默。

## 备选方案

- **在 `prepack-check.mjs` 中直接硬拒裸 `npm pack`**：会破坏外部工具或排查场景下对原始 `npm pack --dry-run` 的只读探查；显式告警 + `prepublishOnly` 硬拒 `npm publish` 更均衡。
- **只在 `export-dist.mjs` 清洗，容忍 `company.mjs` 装原始包**：违背 dev/product parity，dev 侧测不到 `sanitizePackage` 剥离 `devDependencies`/注释/双 README 后的真实形态。

## 后果

- 买到：dev 默认 tarball 安装与正式发布 tarball 共享同一清洗、原子暂存校验与 `releasePipelineFingerprint` 缓存失效管线，消除「本地能装但清洗后坏」与「改 sanitizer 命中旧缓存」两类盲区。
- 付出：`pnpm company` 首次重建时多一次解包/重打包开销（同源码与管线指纹命中缓存时不触发）。
- 未覆盖缺口：人工直接在包目录跑 `npm pack` 仅打印告警而不硬拒（保留只读 `npm pack --dry-run` 排查能力）；`repackSanitizedTarball` 原子重打包路径依赖真进程 `pnpm company --install-only --rebuild` / `export-dist` 验证，不进入 keyless Vitest 进程内单测。

## 验证

- `pnpm vitest run tests/repo/release/dev-install.spec.ts tests/repo/pack/pack-guard.spec.ts tests/repo/release/shipped-shape.spec.ts`：守卫 `company.mjs` 接入 `repackSanitizedTarball`、`prepack-check.mjs` 含 `DSH_SANITIZED_PACK` 告警守卫及 `sanitizePackage` 形状不变量。
- `node packages/company-pack/scripts/prepack-check.mjs`（无 env 打印未清洗提示；传 `DSH_SANITIZED_PACK=1` 静默退出）。
