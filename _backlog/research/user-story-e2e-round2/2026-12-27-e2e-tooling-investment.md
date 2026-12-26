---
topic: E2E 能力版图、缺口与是否还要投资工具（启动/模拟/留痕/日志/截屏/还原）
intent: 用一手代码与实跑回答「是否还需要投 E2E 工具」，把「已够用」与「值得补的薄缝」分开；不新增框架
---

# E2E 工具投资裁决（2026-12-27，只读盘点）

**结论先说**：能力已经很深，且用的是 DSH 原生面（真 profile、真 tarball 安装、真持久化、真浏览器、原生 replay / testkit）。**不买新框架、新 runner、新 DSL、新日志栈、新 gate**。只剩两条真缝值得补：**① 预测回执（receipt）缺可复现身份且在写 token URL；② `--seeded` + `--steps` 没有具名、可复用的场景身份**。两处都是小改（0.5–1.5 天），不需要新目录/新进程。

## 1. 能力版图

| 能力 | 现有资产 | 它证明了什么 | 缺口 |
|---|---|---|---|
| 启动 | `pnpm window --detach` = boot → roster → 真浏览器探针 → `READY`（`tools/dev/window.ts:12-25`）；`ui-scene --isolated` 用官方 web 模板建临时 profile + `plugin add <pack>`（`checks/lanes/ui-scene.entry.ts:164-214`）；`startWeb` / `activateE2eRuntime`（`tools/lib/core/e2e-runtime.ts:193-214`） | 真进程 + 真 profile + 真渲染 | 可以；每个车道各起一次（~25–40s），不阻塞 |
| 模拟 / 种盘 | `tools/drivers/seed-session.ts` 用**真 v4 JSONL 持久化**写会话（110-131）；builder：demo(308) / delivered-then-blocked(379) / seeded-escape-world(554)；`ui-scene` 另种 15 份成品（216-370） | 真冷读、真 projections、时间可控 | 世界 = TS builder + `--seeded` 布尔，无名字、无子集 id，回执里也没有 seed id |
| 交互 | `--steps` JSON：clickText / clickSelector / waitText / expectText / typeText / pressKey（`probes/lib/probe-steps.ts:11-21`；`cdp-probe.ts:954-1036`）；`--slash-check` 自动生成步骤（ui-scene:473-480） | 可见文本/DOM 后的结论 | 只断言**正向** expectText，没有否定断言/可见性断言；没有 per-step 截图；文本选择器脆；`REQ-001` 特例焊在通用 probe 里（cdp-probe.ts:968） |
| 留痕 / 截屏 | `cdp-probe --evidence` → verdict.json、body.txt、console.log、client-errors.json、page.png（630-639、2488）；`--evidence-shots`；ui-scene scene.json + web.log（1418-1435）；host log 断言（1387-1405） | 渲染态 + host log | 证据路径固定落 dev-home 的 diagnosis（`tools/lib/probe/diagnosis.ts:15-18`），不是当前 e2e 根；**receipt 无 argv / git sha / seed id / steps hash**；`ui-scene` 的 scene.json 写入带 token URL（ui-scene:1425）；607 个目录无索引 |
| 日志 / 诊断 | `company-host.log` + `company-client-errors.log`；dev-tab-diag 黑匣子；`pnpm diagnose --live/--tree`；`--debug` overlay（DSH inspector + session-inspector + ui-trajectory） | 真 host/client 日志 | 无 run id 把 evidence ↔ session ↔ log 串起来；保留期/索引临时 |
| 还原 / 重放 | `replay.e2e.ts` 的 snapshot.yml + 会话 + workspace.before/expected；`--keep` | 会话级 transcript 重放 + workspace oracle | **`--ui` 是死 flag**（replay.e2e.ts:172-173；docs/testing.md:13）；UI 场景只能从 flags 重跑；视觉金样只是空壳（`snapshots/visual/company-shell/ui.expected.json`） |

**可复用的 DSH 原生面（已用，不要去重造）**：vitest aliases 直接吃 vendor 的 client-runtime / remote-mock / agent-loop-testkit / tool-testkit / llm-mock-server / loader-smoke / session-snapshot（`vitest.config.ts:47-56`）；replay 吃 vendor normalize/suite/launcher；`--debug` 上原生 inspector。vendor 的 `captureStableAria` / `watchConsole` / `pinBrowserClock`（apps/web scaffold）是 app-local，不是可发布包；本项目 `explore-session.ts` 已复刻同思路。`dsh-experimental-session-search` / `session-turn-outline` 可用但本轮不需要。

## 2. 值得现在补的（按性价比）

1. **Journey manifest v0（0.5–1.5d）**：只在 `ui-scene` 加一个 `--journey <file>` 薄外层——一个 JSON：`{id, seed:'empty'|'seeded'|'demo', lang, steps:[现成 ProbeStep[]], noClaim}`。内部还是走现有 seed builder + 写临时 steps → `cdp-probe`；同一 exit code 0/1/2 与证据目录；只在 scene.json 多写个 journey id。**不**是 DSL、不分支、不循环、不 new runner、不做 CI 门禁。
2. **Receipt v2 + 证据路径修正（0.5–1d）**：scene.json / verdict 记 `argv(redacted) + git sha + seed/journey id + steps hash + 每步 verdict 摘要`；**别写 token URL**；诊断目录跟着当前 DSH_HOME（或写清来源）；让 `e2e:clean` 能清它。
3. **首次失败时 per-step 证据（0.5d）**：失败步骤立即截图 + body + console 尾，复用现有 verdict.steps / writeEvidence。省掉「点完后白屏，到底是哪一步」的整轮重跑。
4. **拆特例 + 给 world 起名（0.25–0.5d）**：把 `REQ-001` 特例从 cdp-probe 挪进 seed 元数据/步骤夹具；builder 命名 `empty`/`demo`/`seeded`。
5. **否定/可见性断言（可选，S）**：`expectNoText` / selector-visible——只在出现真的 false-green 时加；不要先造。

## 3. 不要买 / 已经够

- 新 launcher / temp-home / port / 进程管理：`startWeb` + process-group + `e2e-runtime.ts` 已足够（单写者、lane 串行）。
- 新 seed 引擎 / replay 格式 / browser driver / 日志栈 / inspector 栈 / telemetry：都有真面了。
- `--ui` 的 web 重放 / 移植 vendor apps/web scaffold：不值得。
- 新 gate / CI tier / Story-Charter→test 自动转换：2026-12-25 已裁定「不铺开」（故事可发现率 2/30，含对抗 7/30；见 `_backlog/_archive/settled_issues/2026-12-25-user-story-e2e-exploration.md`）。Story 方法保持「一次性探索脚本住 runtime/tmp」。
- 不照搬 RE-61 的五层重资产 / 100 次 CI 复跑：上一轮已否决。

## 4. 一句话

已经有一套「够用而深」的 DSH 原生 E2E 底子；把「这张回执是谁、哪棵 SHA、哪个 seed、哪几步」补成可复现身份，比再造框架值钱得多。
