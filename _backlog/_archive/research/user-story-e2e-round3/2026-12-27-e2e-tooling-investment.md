---
topic: 第三轮 E2E 工具投资复核（启动 / 模拟 / 留痕 / 日志 / 截屏 / 还原）
intent: 用本轮真跑的摩擦回答「是否还要投工具」；继承第二轮裁决，逐项核它是否落地
---

# E2E 工具投资复核（2026-12-27，第三轮）

**结论先说**：**不买新框架、不加 runner / DSL / 日志栈 / gate**。第二轮的结论仍成立：DSH 原生面（**真 profile + 真 tarball 安装 + 真 v4 持久化 + 真浏览器 + 原生 replay/testkit**）已够用。上一轮点名的两条「值得的薄缝」里，**receipt 卫生 + 身份**本轮已落地（见 §2.5）；`--seeded` 仍只是一个布尔、`--steps` 只是裸 JSON builder（journey manifest 仍待）。本轮新增的结论是：**阻塞点不在「有没有工具」，而在「边界态（在途 / 截断 / 缺席 / 竞态）根本不是一次浏览器导航能造出来的」**——本轮 46 张卡里绝大多数是用 Slot 级真渲染 / 纯函数探针钉下来的（`_backlog/research/user-story-e2e-round3/probes/hunt-*`），真浏览器只做导航发现。别为造这些态去买浏览器幻想框架。

## 1. 本轮实测的能力版图（对第二轮表的复核）

| 能力 | 现有资产 | 本轮实测 | 仍缺 |
|---|---|---|---|
| 启动 | `pnpm window --detach`（`runtime/harness-home`，55177）；`ui-scene --isolated --seeded --keep`（自起 per-profile 实例） | 二者都能起；seeded 实例带 15 成品 + 5 会话，4 个 HQ 空间读完 0 pageerror | `--keep` 的 URL 只能从 stdout 一行里抠；`scene.json` 的 url 已脱敏（§2.5） |
| 模拟 / 种盘 | `seed-session.ts` 真 v4 JSONL + `buildSeededEscapeWorldSpecs` + ui-scene 的 15 份压力成品 | 种子可读、能展开示例、`查看示例场景（3）`、15 份成品 | seeded 的 15 份全带 `result: go`（不在现行词表）→ 全部「元信息异常」；`--seeded` 不可选子世界 / 不能带 named seed id |
| 交互 | `--steps`（clickText / clickSelector / waitText / expectText / typeText / pressKey）；`openExplorationSession` + playwright driver | 用后者走 HQ 四空间 / 会话右栏 / 培养 / 立规矩 / 新会话 + preset picker；**onboarding 覆层要 `openExplorationSession` 的 init-script 才不挡** | `--steps` 无否定断言、无 per-step 截图；裸 `cdp-probe` 走真页面要自己处理事后弹的 onboarding；状态注入（在途 / eof / 缺字段）走不到 |
| 留痕 / 截屏 | verdict.json / body.txt / console.log / client-errors.json / page.png / `--evidence-shots` | 显式 evidence 只给「跑完的这次」；本轮探针通过=钉错，探针已归档 `research/.../probes/`（原执行副本 `runtime/tmp`） | receipt 已有 argv / gitSha / seed / lang / steps 指纹（§2.5）；仍无 run id 索引 → 607 个目录无索引 |
| 日志 / 诊断 | `company-host.log` + `company-client-errors.log`；`pnpm diagnose`；`--debug` | 本轮 tripwire 0 命中 | 没有 run id 把 evidence ↔ session ↔ log 串起来；`--diagnosis` 目录的归属（dev-home vs isolated）没写清 |
| 还原 / 重放 | `replay.e2e.ts`；`--keep` 真实例；ui-scene `--steps` 重放 | 本轮 `--keep` 实例关了就要重起（状态也丢了） | `--ui` 仍是死 flag（上轮已记）；没有 journey manifest（named steps + seed + lang 的一行） |

**DSH 原生面已够用（不要重造）**：vitest aliases → vendor client-runtime / remote-mock / agent-loop-testkit / tool-testkit / llm-mock-server / loader-smoke / session-snapshot；`openExplorationSession` / `attachPageTripwires` / `dismissOnboardingOverlays`（tools/drivers）；`ui-scene` + `cdp-probe`；`replay.e2e`。

## 2. 本轮撞到的具体摩擦（可操作、都很小）

1. **`scene.json` 写 token URL（本轮已修，§2.5）**：此前 `writeReceipt` 原样写 `url`（含 `?token=`）。
2. **receipt 无身份（本轮已修，§2.5）**：此前 `scene.json` 只有 `at` 与 exit code，无 argv / git sha / seed / steps hash。
3. **`--seeded` 不是可复用场景身份**：`--seeded` 只是布尔；要复跑一个边界态只能回读 `_backlog/research/user-story-e2e-round3/probes/hunt-*` 里的探针源码。→ **值得投 S：`--journey <file>`（`{id, seed, lang, steps}` 薄外层），不造 DSL / 新 runner**。
4. **失败步骤的 per-step 证据（仍未做）**：只留终态 page.png；错在哪一步要重跑。→ **值得 M：失败即截当时屏幕 + body + console 尾**（复用 verdict.steps）。
5. **探索探针已在本轮归档**：6 组 `hunt-*` 探针源 + vitest 配置从 `runtime/tmp` 复制到 [`probes/`](probes/)（相对导入/`include` 修正后复跑：hunt-hq 5、hunt-cultivation 6、hunt-desk 6、hunt-resources 4 pass + 2 fail（断言正确行为的红）、hunt-decision 4、hunt-chrome 1）。→ 修这些卡时把红探针**落成 tests/ 的具名守卫**（code fix 同 diff）；本轮不建留驻慢 E2E。

## 2.5 本轮已落地的薄修补（工具面）

- **receipt 卫生 + 身份**（`checks/lanes/ui-scene.entry.ts` 的 `writeReceipt`）：`url` 走 `redactReceiptUrl` → `token=%3Credacted%3E`；并写 `argv`（脱敏）/ `gitSha` / `seed`（seeded|empty）/ `lang` / `stepsSha256` / `stepsCount`。
- 新 helper = `tools/lib/probe/ui-scene-receipt.ts`（纯函数，node:crypto）；单测 `tests/tools/ui-scene-receipt.spec.ts`（5 用例）。
- 实跑 `tsx checks/lanes/ui-scene.entry.ts --isolated` 后看最新 `scene.json`：`url` 为 `.../?token=%3Credacted%3E`，`gitSha` / `seed=empty` / `lang=zh` 齐。
- 仍未做：journey manifest、失败步骤 per-step 证据、steps 否定断言。

## 3. 不投 / 不买

- 新 launcher / temp-home / port / 进程管理、新 seed 引擎、新 browser driver、新日志栈 / telemetry：已有真面（`startWeb` / `e2e-runtime.ts` / `openExplorationSession`），不要。
- 把 `--steps` 升格成通用 DSL / 分支 / 循环 / 新 runner：不做。
- 新 gate / CI tier / Story-Charter → test 自动转换：2026-12-25 已裁定不铺开；本轮 46 张的文本可作手工输入。
- 复刻 RE-61 的五层重资产 / 100 次 CI 复跑：上轮已否决。
- **为边界态造一套「浏览器注入总线」**：本轮证明用 Slot 级真渲染 / 纯函数探针更快更准（46 张里绝大多数）；没有理由花大钱。

## 4. 一句话

**工具面不缺；缺的是把上一轮已同意的两处小修（receipt 身份 + 不再写 token）落地，以及把已立的卡修掉。** 再买框架只会多一层维护债。
