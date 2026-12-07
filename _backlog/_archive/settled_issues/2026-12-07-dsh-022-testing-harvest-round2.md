---
status: 已结
opened: 2026-12-07
closed: 2026-12-07
---

# 推敲：DSH 0.2.2 二轮测试、探针、诊断与防逃逸底座深化

> 立卡：2026-12-07 ｜ 状态：已结 ｜ 类型：Testing/Infra ｜ 毕业：做 ｜ 审查：agent — `5ce8ab26-fa9b-42ad-b7e6-319617fda70a` APPROVE（0 Blocker / 0 Major） ｜ 可关闭：是
>
> **结论/去向**：note — [DSH 0.2.2 二轮测试与探针收获 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-testing-harvest-round2.md)
>
> **研究源**：[`dsh-022-testing-harvest-round2`](../research/dsh-022-testing-harvest-round2/README.md)（一轮对账 + `BUG-597..629` 33 卡失明解剖 + `BUG-001..580` 十大高发逃逸家族 + `vendor/dsh` `0.2.2-rc.5` 二轮严选 7 件套 + 4 处收尾）

**问题与期望结果：** 虽已完成 DSH 0.2.2 一轮收割，但二轮研究核查发现 4 组直接失明点与 1 处现役活缺陷：① `dev-tab-diag` 的 `<title>` `MutationObserver` 与 `BUG-612` 的 `registerTitle` `MutationObserver` 互斥前缀导致微任务级无限互相改写；② 一轮 4 处半成品债务仍在（`--seeded` 未接 CI、`replay`/`snapshot-motion`/`deliverables-check`/`journal-audit`/`quality-loop-audit` 5 处残余外部 `zstd` CLI、`StaticRemoteAccess`/`contextMenuHook`/`mock.streams.fail()` 与真 `dsh-llm-mock-server` 仅空载/烟雾、`cdp-probe.mjs` 重复正则）；③ 浏览器面缺纵向滚动陷阱（`BUG-611` P0 / `BUG-613`）、容器裁剪与遮挡（`BUG-614/615`）、`/api/*` 请求预算（`BUG-627`）、`pinBrowserClock`、`routeWebSocket` 断连自愈与全量 `FULL_COMPANY_ROSTER`/`TestClient.reload()` 装配覆盖；④ CSS `:hover` 粘连（16 处未包 `@media (hover: hover)`）、静态 AST 缺 `client` 根路径 `/api/` / top-level `await` / `crypto.randomUUID` 守卫、缺兄弟消费者同源矩阵（`BUG-600..602/616/617/621..624`）及不可点击的覆盖率棘轮未覆盖定位。期望严守 `vendor/dsh/` 零字节改动、零新增门禁（保 72/72）、零新增探针/Smoke 文件（`probes/` 6/6、`checks/lanes/` 20/20）与零重型外部 npm 依赖，按 Wave 1 → Wave 3 静默自主落地。
**当前情况：** 已完成 Wave 1–3 全量落地与独立只读盲审 APPROVE（0 Blocker），产出实施 Note 并完成双归档。
**未决问题：** 无（仅保留历史预存发现：全量 `pnpm coverage:ratchet` 在 `BUG-581..629` 期间 18 份未改动历史文件与 `cd90ae55` 基线之间存在 30 项预存漂移；本轮二轮直接改动面的全部 9 份插桩源文件在同口径下均为 0 violations 全绿）。
**下一步：** 已归档收口。

---

## Owner 拍板与硬边界

1. **`vendor/dsh/` 严格只读 0 字节改动**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）。
2. **零新增结构门禁**（守住 `72/72`）、**零突破探针/车道上限**（`MAX_SMOKES = 20`、`MAX_PROBES = 6`）、**零新增外部 npm 包**（不引 `fast-check`/`publint`/`oxlint-tsgolint`/OTel；用 Node 24 内置 `node:zlib` 与 Vitest 原生 `--coverage.reporter=json` 代替未提升的 `istanbul-lib-report`）。
3. **仅扩 clean AST 规则于既有静态审计**（不把 `oxlint` 盲扩到含存量告警的脚本目录，而把高信噪客户端规则收入 `checks/lib/company-static-audit.mjs` 与 `tests/client/ui/client-css.spec.ts`）。

## 切片台账

- [x] **Wave 0**：立案与研究/issue 指针双向对齐。
- [x] **Wave 1**：修复 `dev-tab-diag` × `BUG-612` 标题 `MutationObserver` 死循环；升级 `dev-tab-diag` / `diagnose --live`（含 `pluginInventory/list`）/ `window --debug` / `client-load.entry.mjs`；清零 5 处外部 `zstd` CLI 依赖与 `explore-evidence-probe.mjs` 日志拾取漂移；`cdp-probe.mjs` 复用共享常量；`ci.yml` 与 `fresh-clone.yml` 接入 `--seeded`；Commit Anchor #1。
- [x] **Wave 2**：升级 `tools/lib/probe/browser-audit.mjs`（纵向滚动陷阱、`container-clip`、`pinBrowserClock`、`evaluateRpcBudget`、`slot entry crashed` 绊线、`wk-` `[data-tone]` 严检）与 `tools/drivers/explore-session.mjs`（含修复 `dismissOnboardingOverlays` 盲按 Escape）；扩展 `seed-session.mjs` 与 `checks/lanes/ui-scene.entry.mjs --seeded`（`canvas[data-home-whale]` 零残留、RPC 预算、`BUG-611` 内联负控、暗色对比度、卡片与指针态、shortcut 隔离、WS `/api/remote.mux` 断连恢复）；`styles.ts` 全量 `:hover` 包 `@media (hover: hover)` + `client-css.spec.ts` 四项泛化守卫 + `company-static-audit.mjs` 3 条 R5 AST 守卫；Commit Anchor #2。
- [x] **Wave 3**：`company-client-lifecycle-and-surface.spec.ts` 升级 `TestClient.reload()`、全量 `FULL_COMPANY_ROSTER` 装配测试及 `StaticRemoteAccess`/`contextMenuHook` 真实行为消费；`company-panel-contract-generator.spec.ts` 补 `mock.streams.fail()` 与 `company-hq.spec.ts` `ClientSessionReference` 释放后 `.binding` 抛错守卫；扩展兄弟消费者同源矩阵（`delegation-invariants` 先红后修 `huddle-ribbon.tsx` `isSubagentEntry`）、`signoff` 60 组对抗往返（`BUG-626`）、选项穷举（`BUG-628`）与培养回执解析（`BUG-629`）；扩 `dsh-llm-mock-server` 多故障序列测试并核检 `replay.e2e.mjs`；实现零依赖可点击未覆盖定位（`coverage-baseline.mjs` + `coverage-ratchet.mjs`）；撰写实施 Note 并更新 `docs/testing.md`（守 5% headroom）、完成独立只读盲审 APPROVE、同步归档本卡与研究目录；Commit Anchor #3。

## 验收标准

1. `dev-tab-diag` 与 `registerTitle` 共存测试证明 `[dev:<port>] 【角色】...` 有限收敛（零 ping-pong 死循环），且非 dev 态仍守住 `BUG-612` 原生标题。
2. 仓库内 `checks/`、`probes/`、`tools/` 零残留外部 `zstd` 子进程调用；`window --help` 暴露 `--debug`；`diagnose --live` 展示 `pluginInventory/list` 状态；`ci.yml` 与 `fresh-clone.yml` 接入 `--isolated --seeded`。
3. `ui-scene.entry.mjs --isolated --seeded` 在真 Chromium 实跑通过纵向滚动陷阱（含内联负控证明红绿）、`container-clip`、暗色对比度、`BUG-610/611/612/614/616/617/618`、RPC 预算与 WS 断连恢复；`--isolated --seeded --lang en` 与 `--isolated --audit-layout --slash-check` 全绿。
4. `pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm test:checks`、`pnpm verify`（72/72）、`preset.entry.mjs`、`client-load.entry.mjs`、`replay.e2e.mjs`、`coverage:ratchet` 全绿且 `vendor/dsh/` 零字节改动。
5. 经独立只读 `research` 子代理盲审 0 Blocker APPROVE 后产出实施 Note，同步归档本 Issue 卡与 `_backlog/research/dsh-022-testing-harvest-round2/`。

---

## 落地证据

- **Wave 0 & Wave 1 改动系统面**：
  - `packages/company-pack/src/client/index.ts`、`tools/dev/dev-tab-diag/{client.js,index.js}`、`tools/lib/core/{dev-instance.mjs,window-contract.mjs}`、`tools/drivers/dev-process.mjs`、`tools/dev/window.mjs`、`checks/lanes/client-load.entry.mjs`
  - `tools/lib/session/zstd-frames.mjs`、`tools/drivers/zstd.mjs`、`checks/lanes/{replay.e2e.mjs,snapshot-motion.e2e.mjs}`、`checks/audit/{deliverables-check.mjs,quality-loop-audit.mjs,journal-audit.mjs}`、`probes/analyze/explore-evidence-probe.mjs`、`probes/browser-visual/cdp-probe.mjs`、`tools/lib/probe/browser-audit.mjs`、`.github/workflows/{ci.yml,fresh-clone.yml}`
  - `tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/tools/{window-contract.spec.ts,zstd-frames.spec.ts}`、`tests/checks/dev-instance-and-probe.test.mjs`、`tests/BUG-COVERAGE.generated.md`
- **Wave 2 改动系统面**：
  - `tools/lib/probe/browser-audit.mjs`、`tools/drivers/{explore-session,seed-session}.mjs`、`checks/lanes/ui-scene.entry.mjs`
  - `packages/company-pack/src/client/ui/styles.ts`、`checks/lib/company-static-audit.mjs`
  - `tests/client/ui/client-css.spec.ts`、`tests/tools/{browser-audit,company-static-audit}.spec.ts`、`tests/BUG-COVERAGE.generated.md`
- **Wave 3 改动系统面**：
  - `packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`checks/lib/coverage-baseline.mjs`、`checks/audit/coverage-ratchet.mjs`、`docs/testing.md`、`notes/implemented/testing/2026-12-07-dsh-022-testing-harvest-round2.md`
  - `tests/client/{company-client-lifecycle-and-surface,company-panel-contract-generator}.spec.ts`、`tests/client/ux/{company-hq,delegation-invariants,huddle-ribbon}.spec.ts`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/cultivation/cultivation-actions.spec.ts`、`tests/host/startup/startup-workspace.spec.ts`、`tests/host/index/host-loader-and-testkit.spec.ts`、`tests/lib/accounting/signoff.spec.ts`、`tests/tools/{coverage-baseline,window-contract,dev-instance}.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/BUG-COVERAGE.generated.md`
- **实跑命令（Wave 1–3 全量收口通过；含盲审后与双归档后复测）**：
  - `node tools/dev/build-client.mjs`、`pnpm typecheck`、`pnpm lint`（`Found 0 warnings and 0 errors`，`company-static-audit: scanned=208 violations=0`、`testAsNever=586`、`testAsUnknownAs=186`）、`pnpm dup`（`0.00%`）
  - `pnpm test`（335 文件 / 3,514 用例 PASS）、`pnpm test:checks`（19 PASS / 0 FAIL）、`pnpm notes:audit --strict`、`pnpm verify`（72/72 ALL PASS）、`git diff --name-only vendor/dsh` 空
  - 二轮改动面 9 份插桩文件 `vitest run --coverage` + `checkIncrementalCoverage` 全部 0 violations；另附真实观测：`pnpm coverage:ratchet -- --force` 全仓跑通 335 文件并在违例项输出可点击 `file:line:col` 坐标，其中 30 项 failure 来自 pre-Round-2 `cd90ae55..6c7efd76` 期间 18 份未改动文件基线漂移（本轮有意不修改 `coverage-baseline.json` 掩盖）
  - `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs`（ALL PASS，含首次瞬态 HTTP keep-alive `fetch failed` 后重跑稳定 ALL PASS）、`node checks/lanes/client-load.entry.mjs`（ALL PASS）、`node checks/lanes/replay.e2e.mjs`（5/5 runnable ALL PASS）
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --seeded`、`--isolated --seeded --lang en`、`--isolated --audit-layout --slash-check`（三档 ALL PASS）与 `node probes/analyze/diagnose-probe.mjs --live --no-fetch --json`（exit 0）
  - `node checks/lanes/snapshot-motion.e2e.mjs`、`node tools/dev/window.mjs --help`
  - 独立只读 `research` 子代理盲审（`5ce8ab26-fa9b-42ad-b7e6-319617fda70a`）：`APPROVE`（0 Blocker / 0 Major；4 Minor 已同 Diff 吸收）。
