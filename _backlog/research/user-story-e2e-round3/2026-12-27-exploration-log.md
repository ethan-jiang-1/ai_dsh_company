---
topic: 用户故事第三轮实跑记录：28 张修复后的基线、真浏览器巡检、探针与证伪
intent: 逐条记下「跑了什么命令、观察到什么、证据在哪」，让每张缺陷卡都能被重新走到；不把通过当安全
---

# 实跑记录（2026-12-27，第三轮）

运行面：隔离 seeded 世界 `tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep`（`runtime/tmp/ui-scene-HjpNDX/home` 的拼装：15 份压力成品 + 5 个种子会话）与开发观察窗 `runtime/harness-home`（55177）。探针已归档到 `_backlog/research/user-story-e2e-round3/probes/hunt-*`（tracked；原执行副本在 `runtime/tmp`，归档后修正了相对导入与 vitest include 并复跑通过）；本轮**只报不修**。

## 0. 基线（先证明起点是绿的）

| 命令 | 观察 |
|---|---|
| `source tools/dev/env.sh && pnpm verify` | `verify: ALL PASS`；⚠ 2 条警告：`dist-freshness`（_dist 落后）/ `backlog-gc-due`（fixed_bugs 139 张 > 120 软水位） |
| `pnpm test` | **460 files / 5061 tests 全绿**（124.92s） |
| `tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep` | `ALL PASS`；隔离 home `runtime/tmp/ui-scene-HjpNDX`；15 份成品 / 5 个种子会话 / 4 个 HQ 空间；0 pageerror、0 console error |
| 开发观察窗 55177 | 正常加载；`runtime/harness-home` 3 个 workspace 可选 |

## 1. 真浏览器巡检（seeded 实例 + 开发观察窗）

| 步骤 | 观察 |
|---|---|
| seeded 首屏 → 要务 | 出厂示例横幅、3 条已出成品、`查看示例场景（3）` → 3 张样例卡可展开 |
| 决策与成品 | 共 15 份成品 / 已发布 1 / 待核验 14 / 全部 15 / 活跃 15 / 归档 0；2026-12 15 份；台账 15 场动议 |
| 底牌与规矩 | 公司底牌字段 5 行；红线 24 条（显式「仅展示前 24 条」）；策略 3 行；规矩库「当前筛选下暂无已生效规矩」 |
| 高管班子 | 6 张角色卡（在线/待命）；「查看档案」→ 新会话右侧打开 CEO 档案（近期参与动议 8 条） |
| 立规矩（CEO） | overlay 打开：适用高管 6 个、正文、补充说明、立刻生效；空正文时「立刻生效」disabled；填写并提交 → toast「已为 CEO 立下规矩并生效 · 撤销」 |
| 培养 CEO | 独立培养页可开（返回高管班子、开始记录一项工作、需要我处理 / 已采纳 / 工作笔记 / 赞踩） |
| 新会话 + preset picker | 角色按钮 CEO → menu 6 项（CEO 统筹 + 5 专项）；选 CFO → 按钮变 CFO、侧栏出现 F |
| 已中断 CEO 会话（1 天） | 停止态 + 子代理席位（CMO「终态未知」）；右栏作战室有「边跑边读·过程草稿」、任务拆解折叠区 |
| 右栏 / 档案室 | `打开右侧边栏` → 开始 guide；guide 卡进入作战室；`新标签页` 可再开档案室入口 |
| 全流程 tripwire | 0 pageerror、0 console error、0 HTTP>=400（对比：`changes.summary` 404 本轮未出现） |

观察（不立案）：页面首屏在 `HARNESS Loading plugins…` 之后有约 1.2–2.4s 的英文界面（`DSH Dream Team / No sessions yet`），随后才切 zh——疑似 DSH locale 设置异步加载前的默认；未归因到 company-pack，记为观察。seeded 15 份成品全显「元信息异常」是因为种子 `result: go` 不在现行 `META_RESULTS` 词表（种子自带的 stress 值，非 UI bug）。

## 2. 探针（keyless；探针通过 = 固化「当下的错误行为」）

| 组 | 命令 | 结果 |
|---|---|---|
| hunt-hq | `npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-hq/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-hq/stale.spec.tsx _backlog/research/user-story-e2e-round3/probes/hunt-hq/pulse-seat.spec.tsx --reporter=verbose` | 5 passed → 确认 1212 / 1213 / 1215 / 1217 / 1214；另 `npx tsx _backlog/research/user-story-e2e-round3/probes/hunt-hq/present-label.ts` → 1216 |
| hunt-resources | `npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-resources/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-resources/{role-date-pending.spec.ts,pending-sources-truncation.spec.tsx,brief-swallow.spec.ts,citation-fullwidth-stop.spec.ts,brief-leak.spec.ts} --reporter=verbose` | 5 passed / 2 failed（两 failed 是「期望正确」的断言，正是红）→ 1219 / 1220 / 1221 / 1222 / 1224 |
| hunt-cultivation | `npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-cultivation/vitest.config.ts --reporter=verbose` | 6 passed → 1226 / 1227 / 1228 / 1229 / 1230 / 1231 |
| hunt-decision | `npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-decision/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-decision/{queue-drop.spec.tsx,options-unreadable-invalid.spec.tsx,loaded-and-review.spec.tsx} --reporter=verbose` | 4 passed → 1234 / 1235 / 1236 / 1237 |
| hunt-desk | `npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-desk/hunt-desk-vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-desk/{seat-status.spec.tsx,stale-stream.spec.tsx} --reporter=verbose` | 6 passed → 1242 / 1243 / 1244 / 1245 |
| hunt-chrome | `npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-chrome/vitest.tmp.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-chrome/subagent-title-confirm.spec.ts --reporter=verbose` | 1 passed → 1252；其余（1250/1251/1253/1254/1255/1256/1257）为代码阅读 + 逐行命令确认 |

另：`_backlog/research/user-story-e2e-round3/probes/hunt-*/` 的探针是**一次性发现雷达**（归档为研究材料，未升格 `tests/` 常驻回归）；每条缺陷卡 `## 复现` 都带同一条可重跑命令。

## 3. 证伪 / 不立案

- `formatBoardDecisionQuestion` 把 notes 放进 `cleanQuestion`：单测 V6.5 已把「cleanQuestion 含 notes」钉为**期望**（tests/lib/accounting/board-decision.spec.ts:104-127）→ 不是缺陷，不立案。
- 单条 review 的 skipped 无 indicator：已立 1237（P2）。
- `全员五人` 修法对精确两串的兼容：旧写法兼容缺口立 1225（P2）；现行 live 台账 58 行对拍 0 mismatch。
- seeded 空壳底牌英文（第二轮观察）：未复测，沿用不立案。
- 页面首屏英文闪烁：观察，未立案（疑似 vendor locale 初始默认）。
- 未发现：本轮没有证实任何 P0（没有数据损坏 / 不可逆错误 / 大面积死路）。

## 4. 收口（2026-12-27）

- 46 张缺陷卡 `BUG-1212..1257`：**21 P1 + 25 P2**。8 个源簇：attention/HQ 边界 7 · resources 卷宗 7 · cultivation 8 · startup/preset 8 · desk/host 8 · chrome/i18n/a11y 8 · 其它。
- 本轮只动 `_backlog/`（含归档到 research 的探针源）；`vendor/dsh` 零字节；未修代码（待用户授权）。
- `pnpm verify` 绿（新卡入索引后复核）。
