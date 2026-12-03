# Agent Note: 防绿转黄红三道前置护栏（孤儿 Note 门禁 / 发布联动 / 禁读 `_dist` 温床）

Status: implemented

> Owns: `checks/gates/notes-supersession.mjs#notesSupersessionProblems`
> Pin: `tests/checks/notes-supersession.test.mjs`
> Supersedes: 无

## 问题

2026-12-03 完成 12 维全绿恢复后复盘发现三类「平时本地 PASS、一换人或到 CI/发版阶段才突然转黄转红」的机制断点（追踪于[问题卡](../../../_backlog/_archive/settled_issues/2026-12-03-preventive-drift-rail-hardening.md)）：
1. `notes:audit` 的活区零入链检查（`orphansAnyDoc`）未进 `pnpm verify`，文档改名/删除或新增 Note 漏挂入链时，平时本地提交完全无感，直到人工审计才暴露；同时 `checks/gates/notes-supersession.mjs` 头注点名的自测文件尚未落盘。
2. `pnpm release --bump` 只更新 `package.json`、`CHANGELOG.md` 与 `market-index.json`，未同步刷新 `market-index.staged.json` 与 `docs/reference/package-catalog.generated.md`；`pnpm release --prepare` 未调用 `writeClientBuildFingerprint`，紧接着跑 `pnpm release --verify` 时会在 `client-load-smoke` 意外拦停。
3. `tests/repo/structure/layering.spec.ts` 只扫 `tests/**/*.spec.ts(x)` 而漏扫 `tests/checks/*.test.mjs`，且未禁止测试读取仓库根 gitignored `_dist/` 产物（`release-manifest.json` / tarball），导致本地暖树全绿的测试一进 fresh clone / CI 就因 `_dist/` 缺席而炸。

## 决定

1. **孤儿 Note 与取代回链合一进 `pnpm verify`（零新增 gate 文件）**：在 [`checks/gates/notes-supersession.mjs`](../../../checks/gates/notes-supersession.mjs) 导出 `notesSupersessionProblems(root)`，在取代回链检查之外直接复用 `auditNotes` + `collectCurrentDocs(root)` 对 `orphansAnyDoc` 判红，守住 `MAX_GATES` 不胀；同步补齐 [`tests/checks/notes-supersession.test.mjs`](../../../tests/checks/notes-supersession.test.mjs) 并刷新生成盘面。
2. **发布链 `--bump` / `--prepare` 自动联动**：在 [`tools/lib/release/market-index.mjs`](../../../tools/lib/release/market-index.mjs) 新增纯函数 `updateStagedMarketIndex`，使 [`tools/release/release.mjs`](../../../tools/release/release.mjs) 的 `bump()` 在存在 `market-index.staged.json` 时同步更新版本/日期/reason 并执行 `tools/repo/gen-catalog.mjs --write`；`build()` 在 `export-dist.mjs` 后调用 `writeClientBuildFingerprint(ROOT)` 与 `tools/dev/build-client.mjs` 对齐。
3. **封死测试面读取仓库根 gitignored `_dist/`**：在 [`tests/repo/structure/layering.spec.ts`](../../../tests/repo/structure/layering.spec.ts) 新增 `gitignoredDistReadProblems` 扫全量 `tests/**/*.spec.ts(x)` 与 `tests/checks/*.test.mjs`，拒绝向仓库根 gitignored `_dist/` 的读取或复制（唯一豁免 tracked `_dist/安装手册.md` 与 `mkdtempSync` 临时夹具）。

## 备选方案

- **另起第 75 个门禁文件检查孤儿 Note**：违背不新增 `checks/gates/` 的减肥纪律且分散 Note 图约束，故合入既有 `notes-supersession.mjs`（一主责、零扩容）。
- **只更新 `release-runbook.md` 提醒开发者 `--bump` 后手跑 `gen-catalog` 与 `build-client`**：过往漂移证明多步手工顺序必然被遗漏，只有把联动写进 `release.mjs` 才能做到零猜测复跑。
- **只在 CI 用静态分析规则拦截读取 `_dist/`**：不如直接挂在每秒必跑的 `layering.spec.ts` 里，顺带补齐 `tests/checks/*.test.mjs` 的目录盲区并自带正负自证。

## 后果

- **买到的保证**：任何孤儿 `implemented` Note 在 `pnpm verify` / `pre-push` 当轮即红；`--bump` 与 `--prepare` 不再留出版本/目录/client 指纹半成品；测试侧若再偷读本地 `_dist/` 温床会在 `pnpm test` 立即被截停。
- **付出与未覆盖缺口**：`notes-supersession` 在增量校验时会多走一次 `collectCurrentDocs`；`layering.spec.ts` 仅拦截显式 `ROOT`/`repoRoot`/相对 `_dist/` 路径模式，不解析任意变量别名传递；完整 `release --bump` 的 Git 状态流因需工作树干净留作发布按需路径（单测覆盖 `updateStagedMarketIndex` 与接线断言，实跑覆盖 `--prepare` / `--verify` / `--check`）。

## 验证

- 门禁负例与自测：`pnpm test:checks` 执行 [`tests/checks/notes-supersession.test.mjs`](../../../tests/checks/notes-supersession.test.mjs) 验证空目录闭门、孤儿 Note 判红、活文档入链豁免与 `archived` 目标豁免；真树对 `docs/contracts/presets.md` 移除 `notes/implemented/` 入链时 `node checks/run-gates.mjs` 报 `FAIL notes-supersession`。
- 全量质量环与发布链：`pnpm verify`、`pnpm notes:audit --strict`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm coverage:ratchet`、`pnpm release --prepare --force && pnpm release --verify && pnpm release --check --allow-pre-publish-index` 均作为收口门，任一退化即阻断。
