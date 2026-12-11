---
status: 已定性
opened: 2026-12-07
---

# DSH 0.2.2 测试、探针、检测、日志与端到端能力二轮查漏借鉴

> 问题：一轮收割（`37d2f530` + `c9d4b322`）已落地后，对照 0.2.1–0.2.2 全量历史 E2E 捕获逃逸（`BUG-001..580`，579 卡）与一轮之后仍逃逸的 33 张 DSH 0.2.2 缺陷（`BUG-597..629`，含 4 张 P0），复盘一轮半成品与遗漏，并从 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）严选出「少而精、极顺手、能直接落进 `tools/` / `probes/` / `tests/` / `checks/`」的二轮增量能力。
> 消费者：[DSH 0.2.2 二轮测试、探针、诊断与防逃逸底座深化](../../settled_issues/2026-12-07-dsh-022-testing-harvest-round2.md)（Owner 已定性立案并授权 Wave 1–3 自主落地）
> 产出的卡：[2026-12-07-dsh-022-testing-harvest-round2.md](../../settled_issues/2026-12-07-dsh-022-testing-harvest-round2.md) · Note = [二轮测试与探针收获 Note](../../../../notes/implemented/testing/2026-12-07-dsh-022-testing-harvest-round2.md)
> 结论：在一轮已落地基础上，严选 7 组高杠杆、极顺手的 DSH `0.2.2-rc.5` 原生能力（Built-Bundle `./client` + 全量 `WEB_PROFILE_BUNDLES`/`official` 组合、`browser-audit`/`ui-scene --seeded` 升级纵向滚动陷阱+容器裁剪+模态/IME+内建负控、`startup-rpc-budget`+`routeWebSocket('/api/remote.mux')`+`pinBrowserClock`、`AssistantStreamAccumulator`/`dsh-llm-replay`/`llm-mock-server` 无密钥流式与 HITL 驱动、CSS 静态守卫族+`verify-cordis-config` 平面隔离+`verify-client-route-resolution`+`publint`、`captureStartupComposition` 隔离作用域侦测+`dev-tab-diag` 升级+`slot entry crashed` 绊线+`window --debug`、`oxlint` `typeAware`+`coverage-uncovered-locations`/`fork-diagnostics`+跨兄弟消费者同源不变量+`HarnessError`）外加 4 处一轮半成品收尾（含现场实锤的 `dev-tab-diag` × `BUG-612` 标题双 `MutationObserver` 死循环与 `--seeded` 补进 CI），可正面覆盖 33/33（含 4/4 P0）二轮逃逸缺陷并显著简化历史 0.2.1 脆性 E2E。
> 归档：2026-12-07

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-07-escape-forensics-and-round1-audit.md](2026-12-07-escape-forensics-and-round1-audit.md) | 现状对账与逃逸解剖：复盘一轮半成品与现场缺陷、`BUG-597..629` 全量 33 卡失明根因，以及 `BUG-001..580` 历史 E2E 十大高发家族现状 | 2026-12-07 |
| [2026-12-07-dsh-022-round2-gems-and-landing-map.md](2026-12-07-dsh-022-round2-gems-and-landing-map.md) | 上游漏挖与二轮方案：盘点 `vendor/dsh`（`dsh-v0.2.2-rc.5`）一轮遗漏的 15 项原生机制，严选二轮核心 7 件套 + 4 处收尾，附 33/33 反事实对账与落点地图 | 2026-12-07 |
