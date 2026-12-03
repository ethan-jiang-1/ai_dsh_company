---
status: 已结
opened: 2026-12-03
---

# 防绿转黄红三道前置护栏落地（孤儿 Note 门禁化 / 发布链自动联动 / 禁偷读温床产物）

> 立卡：2026-12-03（用户授权 setup goal 静默自主沉淀防复发护栏）｜ 状态：已结（2026-12-03）｜ 毕业：做 ｜ 类型：Task ｜ 审查：agent（P5 独立只读盲审 · 两轮）— VERDICT PASS，0 blocker ｜
>
> **结论/去向**：note — [三道护栏 Note](../../../notes/implemented/process/2026-12-03-preventive-drift-rails.md)（已沉淀为防复发前置护栏 Note 并双轮盲审 PASS）

**问题与期望结果：** 2026-12-03 刚完成 12 维全绿修复，但复盘暴露三类“人没记全或只在 CI 才炸”的机制断点：① `notes:audit` 的活区零入链检查（`orphansAnyDoc`）未进 `pnpm verify`，归档/删改文档易悄悄留出孤儿 Note；② `pnpm release --bump` 未同步更新 `market-index.staged.json` 与 `docs/reference/package-catalog.generated.md`，且 `pnpm release --prepare` 未通过 `writeClientBuildFingerprint` 刷新客户端构建指纹，导致紧接着 `--verify` 时 `client-load-smoke` 拦停；③ `layering.spec.ts` 仅扫 `.spec.ts(x)` 未扫 `tests/checks/*.test.mjs`，也未禁止测试读取本地 gitignored `_dist/` 温床产物（`release-manifest.json` / `.tgz`），CI / fresh clone 会直接 `ENOENT`。

## 范围与改造清单

1. **孤儿 Note 入 `pnpm verify`（不增加 `checks/gates/` 文件数，守住 `MAX_GATES = 74`）**：
   - 在 `checks/gates/notes-supersession.mjs` 导出 `notesSupersessionProblems(root)`，在既有取代回链之外复用 `auditNotes` + `collectCurrentDocs(root)` 检查 `orphansAnyDoc`（任意 `implemented` Note 在当前活文档与 Note 中零入链直接红）。
   - 补建其头注原已点名的 `tests/checks/notes-supersession.test.mjs` 覆盖「取代缺回链红 / 目标 archived 豁免 / 零入链红 / 有文档入链绿」，并补真树负例留证。
2. **发布链自动联动（消除多步手工断档）**：
   - 在 `tools/lib/release/market-index.mjs` 新增 `updateStagedMarketIndex(staged, { version, since })` 纯函数；`tools/release/release.mjs` 的 `bump()` 同步更新 `market-index.staged.json` 并执行 `node tools/repo/gen-catalog.mjs -- --write`；`build()` 在 `export-dist.mjs` 后调用 `writeClientBuildFingerprint(ROOT)`，并在 `repackHint()` / `docs/guides/release-runbook.md` 同步干净提交后重打路径。
   - 在 `tests/repo/pack/market-index.spec.ts` 与 `tests/repo/release/docs-only.spec.ts` 补对应单测与契约断言。
3. **封死测试读取本地 gitignored `_dist/` 温床产物**：
   - 在 `tests/repo/structure/layering.spec.ts` 把扫描集合扩至 `tests/checks/*.test.mjs` 与 `tests/**/*.spec.ts(x)`，拦截读取仓库根 gitignored `_dist/release-manifest.json` / `_dist/*.tgz`（`INSTALL` 手册 `_dist/安装手册.md` 与 `mkdtempSync` 自建夹具不受影响），并自带正负回归测试。
4. **收口、盲审与归档**：
   - 落盘 `notes/implemented/process/2026-12-03-preventive-drift-rails.md` 并挂入现行指南；跑通全量验证 + `pnpm coverage:ratchet` + `release --prepare --force` / `--verify` / `--check`；由无历史上下文的只读 `research` 子代理盲审清零 blocker 后归档本卡。

## 验收标准

- `pnpm verify`、`pnpm lint`、`pnpm typecheck`、`pnpm dup`、`pnpm test:checks`、`pnpm test`、`pnpm notes:audit --strict`、`pnpm coverage:ratchet` 全部退出码 `0`。
- 对任意 `notes/implemented/` Note 移除全部活区入链后 `node checks/run-gates.mjs` 报 `FAIL notes-supersession`，且 `tests/checks/notes-supersession.test.mjs` 独立可跑并通过。
- `tests/repo/structure/layering.spec.ts` 对向 `join(ROOT, '_dist')` 或 `ROOT + '/_dist/release-manifest.json'` 的读取测试样本能实测失败，且当前仓全扫描违规 `0`。
- `tools/release/release.mjs` 经实跑 `pnpm release --prepare --force && pnpm release --verify && pnpm release --check --allow-pre-publish-index` 全绿（无需额外手跑 `build-client.mjs`），且 `updateStagedMarketIndex` 有正负单测覆盖。
- 独立只读 `research` 子代理对照 `git diff` 与 `policy §P5` 四输入盲审 PASS（0 blocker）。

## 落地证据

- **改动系统面**：`checks/gates/notes-supersession.mjs`（合入 `orphansAnyDoc` 活区零入链门禁）+ `tests/checks/notes-supersession.test.mjs` + `tests/CENSUS.generated.md`；`tools/lib/release/market-index.mjs`（`updateStagedMarketIndex`）+ `tools/release/release.mjs`（`--bump` 联动 staged/catalog、`--prepare` 刷新 client 指纹）+ `docs/guides/release-runbook.md` + `tests/repo/pack/market-index.spec.ts` + `tests/repo/release/docs-only.spec.ts`；`tests/repo/structure/layering.spec.ts`（`gitignoredDistReadProblems` 禁读仓库根 gitignored `_dist/` 并扩展扫描 `tests/checks/*.test.mjs`）；`notes/implemented/process/2026-12-03-preventive-drift-rails.md`。
- **实跑验证命令**：`pnpm typecheck && pnpm lint && pnpm dup && pnpm verify && pnpm notes:audit --strict && pnpm test:checks && pnpm test && pnpm coverage:ratchet --force && source tools/dev/env.sh && pnpm release --prepare --force && pnpm release --verify && pnpm release --check --allow-pre-publish-index`。
