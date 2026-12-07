---
status: 待落地
opened: 2026-12-07
---

# 推敲：DSH 0.2.2 二轮测试、探针、诊断与防逃逸底座深化

> 立卡：2026-12-07 ｜ 状态：待落地 ｜ 类型：Testing/Infra ｜ 毕业：做 ｜ 审查：owner — 用户明确授权「你是Owner、立案后直接自主落地」；落地收口仍须独立只读 `research` 子代理盲审 APPROVE ｜ 可关闭：否
>
> **结论/去向**：note — Wave 3 收口产出实施 Note 并入链至 [docs/testing.md](../../docs/testing.md) §5（防线演进）
>
> **研究源**：[`dsh-022-testing-harvest-round2`](../research/dsh-022-testing-harvest-round2/README.md)（一轮对账 + `BUG-597..629` 33 卡失明解剖 + `BUG-001..580` 十大高发逃逸家族 + `vendor/dsh` `0.2.2-rc.5` 二轮严选 7 件套 + 4 处收尾）

**问题与期望结果：** 虽已完成 DSH 0.2.2 一轮收割，但二轮研究核查发现 4 组直接失明点与 1 处现役活缺陷：① `dev-tab-diag` 的 `<title>` `MutationObserver` 与 `BUG-612` 的 `registerTitle` `MutationObserver` 互斥前缀导致微任务级无限互相改写；② 一轮 4 处半成品债务仍在（`--seeded` 未接 CI、`replay`/`snapshot-motion`/`deliverables-check`/`journal-audit`/`quality-loop-audit` 5 处残余外部 `zstd` CLI、`StaticRemoteAccess`/`contextMenuHook`/`mock.streams.fail()` 与真 `dsh-llm-mock-server` 仅空载/烟雾、`cdp-probe.mjs` 重复正则）；③ 浏览器面缺纵向滚动陷阱（`BUG-611` P0 / `BUG-613`）、容器裁剪与遮挡（`BUG-614/615`）、`/api/*` 请求预算（`BUG-627`）、`pinBrowserClock`、`routeWebSocket` 断连自愈与全量 `FULL_COMPANY_ROSTER`/`TestClient.reload()` 装配覆盖；④ CSS `:hover` 粘连（16 处未包 `@media (hover: hover)`）、静态 AST 缺 `client` 根路径 `/api/` / top-level `await` / `crypto.randomUUID` 守卫、缺兄弟消费者同源矩阵（`BUG-600..602/616/617/621..624`）及不可点击的覆盖率棘轮未覆盖定位。期望严守 `vendor/dsh/` 零字节改动、零新增门禁（保 72/72）、零新增探针/Smoke 文件（`probes/` 6/6、`checks/lanes/` 20/20）与零重型外部 npm 依赖，按 Wave 1 → Wave 3 静默自主落地。
**当前情况：** 已定性并立案待落地；Wave 1 启动中。
**未决问题：** 无（Owner 已拍板全部取舍与边界）。
**下一步：** 按 Wave 1（止血+消债+live诊断）→ Wave 2（浏览器滚动/裁剪/RPC/时钟/WS + CSS/AST 守卫）→ Wave 3（全装配/兄弟同源/断流容错/可点覆盖率 + 盲审与双归档）落地。

---

## Owner 拍板与硬边界

1. **`vendor/dsh/` 严格只读 0 字节改动**（[policy §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）。
2. **零新增结构门禁**（守住 `72/72`）、**零突破探针/车道上限**（`MAX_SMOKES = 20`、`MAX_PROBES = 6`）、**零新增外部 npm 包**（不引 `fast-check`/`publint`/`oxlint-tsgolint`/OTel；用 Node 24 内置 `node:zlib` 与 Vitest 原生 `--coverage.reporter=json` 代替未提升的 `istanbul-lib-report`）。
3. **仅扩 clean AST 规则于既有静态审计**（不把 `oxlint` 盲扩到含存量告警的脚本目录，而把高信噪客户端规则收入 `checks/lib/company-static-audit.mjs` 与 `tests/client/ui/client-css.spec.ts`）。

## 切片台账

- [x] **Wave 0**：立案与研究/issue 指针双向对齐。
- [x] **Wave 1**：修复 `dev-tab-diag` × `BUG-612` 标题 `MutationObserver` 死循环；升级 `dev-tab-diag` / `diagnose --live`（含 `pluginInventory/list`）/ `window --debug` / `client-load.entry.mjs`；清零 5 处外部 `zstd` CLI 依赖与 `explore-evidence-probe.mjs` 日志拾取漂移；`cdp-probe.mjs` 复用共享常量；`ci.yml` 与 `fresh-clone.yml` 接入 `--seeded`；Commit Anchor #1。
- [x] **Wave 2**：升级 `tools/lib/probe/browser-audit.mjs`（纵向滚动陷阱、`container-clip`、`pinBrowserClock`、`evaluateRpcBudget`、`slot entry crashed` 绊线、`wk-` `[data-tone]` 严检）与 `tools/drivers/explore-session.mjs`（含修复 `dismissOnboardingOverlays` 盲按 Escape）；扩展 `seed-session.mjs` 与 `checks/lanes/ui-scene.entry.mjs --seeded`（`canvas[data-home-whale]` 零残留、RPC 预算、`BUG-611` 内联负控、暗色对比度、卡片与指针态、shortcut 隔离、WS `/api/remote.mux` 断连恢复）；`styles.ts` 全量 `:hover` 包 `@media (hover: hover)` + `client-css.spec.ts` 四项泛化守卫 + `company-static-audit.mjs` 3 条 R5 AST 守卫；Commit Anchor #2。
- [ ] **Wave 3**：`company-client-lifecycle-and-surface.spec.ts` 升级 `TestClient.reload()`、全量 `FULL_COMPANY_ROSTER` 装配测试及 `StaticRemoteAccess`/`contextMenuHook` 真实行为消费；`company-panel-contract-generator.spec.ts` 补 `mock.streams.fail()` 与 `ClientSessionReference` 释放后访问抛错守卫；扩展兄弟消费者同源矩阵（`delegation-invariants`）、`signoff` 对抗往返（`BUG-626`）及选项穷举（`BUG-628`）；扩 `dsh-llm-mock-server` 多故障序列测试并核检 `replay.e2e.mjs`；实现零依赖可点击未覆盖定位（`coverage-baseline.mjs` + `coverage-ratchet.mjs`）；撰写实施 Note 并更新 `docs/testing.md`（守 5% headroom）、完成独立只读盲审 APPROVE、同步归档本卡与研究目录；Commit Anchor #3。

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
- **实跑命令（Wave 1 & Wave 2 验收通过；Wave 3 追加）**：
  - `node tools/dev/build-client.mjs`、`pnpm typecheck`、`pnpm lint`（`Found 0 warnings and 0 errors`，`company-static-audit: scanned=208 violations=0`）、`pnpm dup`（`0.00%`）
  - `pnpm test`（335 文件 / 3,502 用例）、`pnpm test:checks`（19 PASS / 0 FAIL）、`pnpm verify`（72/72 ALL PASS）
  - `node checks/lanes/snapshot-motion.e2e.mjs`、`node probes/analyze/diagnose-probe.mjs --live --no-fetch --json`、`node tools/dev/window.mjs --help`、`source tools/dev/env.sh && node checks/lanes/client-load.entry.mjs`
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --seeded`、`--isolated --seeded --lang en`、`--isolated --audit-layout --slash-check`（三档 ALL PASS）
