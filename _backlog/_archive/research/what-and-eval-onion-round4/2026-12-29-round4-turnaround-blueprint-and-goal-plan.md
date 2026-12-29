---
topic: 四轮零重复总对照、R4-W0..W3 Behavioral What 契约、Frontier 决策与 /goal 蓝本
intent: 把第四轮剥洋葱研究收敛为可执行、无代理 KPI、严守红线的四波落地路线与待拍板决策问题
---

# 四轮根本改观蓝图、`R4-W0..W3` What 契约与 `/goal` 方案（HEAD `0de452e0`）

## 一、R1–R4 零重复总对照与 Matt OS 落地映射

| 维度 | R1–R3 已完成（零重做） | **R4 新增核心突破（补真咬合）** | 对应 Matt 原典 |
|---|---|---|---|
| 硬功夫 / Seam | `HOST_TOOL_TIERS`、4 命令族 codec、首处 Zod、`quality-loop-precheck` 单源 | `defineCompanyHostTool` 真裹 `execute()`（6/6 工具）+ `validate_deliverable` 全角色 + Layer-1 五洞闭死 + `/cultivation` codec + `encodeCheckCommand` 接线 + 高危 HTTP/`localStorage`/盘 JSON Zod | `06/what-to-build` + `06/what-to-evaluate` |
| 架构与测试 | v2 域覆盖率、19 条 HQ 毕业、`client/` 零环零跨域 | `src-layering` 锁死 `host/`/`lib/` 零环与子域棘轮 + `mirror.spec.ts` 松绑 + 退役 `wave3-b/b2/c` 与 188L `<Probe>` + 消除 `readFileSync` 刮源码 | `setup-ts-deep-modules` + `codebase-design` |
| 流程与速度 | `SLACK_FLOOR` 降 WARN、28 篇封存、58→57 门 | `run-gates.ts` 惰性加载（13.8×）+ `notes:drift` 单次 `git log`（39.5×）+ `pre-push` 并行 Wave 1 + `What 契约` 机械门 + `doc-budget`/Note 解窒 + 修 4 项遥测缺陷 + 消 5 处规则矛盾 | `cut-the-how` + `diagnosing-bugs` + `retro` |
| 产品智能体与 Eval | `motion-ledger.md` 对齐、`failure-trace.ts` 超时留证、Tier-A 脚手架 | 离线 Eval 隔离（`DSH_COMPANY_BROWSER=off` + 剥离 `tool-web`）+ Lead `turn/end` 单角色 Tier-A + 全 `outcome=0` 留 trace + 新增 `close_motion` 工具 + 消提示词内战/泄漏 + 校准集接 Layer-1 与对抗坏稿 + `cases.json` 实质断言 | `06/what-to-evaluate-ai` + `writing-for-agents` |

## 二、四波落地路线（严格按 Behavioral What 契约书写）

### `R4-W0` · 安全闭环、Layer-1 闭洞与离线 Eval 隔离（前置解锁）

- **Current -> Desired**：`defineCompanyHostTool` 仅包 2/6 工具且不拦 `execute()`，`validate_deliverable` 封杀 CMO，`init_motion` 后缀误判，`quality_loop_verify` 生产必 fail-open，Eval 混入外网 `web_search`、真 Chromium、递归子代理且非超时零 trace → 全部 6 个全局工具经工厂强执写闸与 read-only 沙箱（带 `onBlocked` 输出映射），`validate_deliverable` 放开至 `all-company-roles`（support 仍全禁），`init_motion` 精确比对 slug（含 `deliverables-archive/`），Layer-1 预检统一兼容 `Artifact path:` / 中英文加粗表格 / 表头列解析并 fail-closed，离线 Eval 隔离浏览器与联网并在 Lead `turn/end` 与全部 `outcome=0` 落脱敏 trace。
- **失败路径 User Stories**：① read-only 沙箱下调用 `request_signoff` 或无 `fs` 兜底的 `cultivation_propose` 零落盘拒写；② CMO 调用 `validate_deliverable` 自检 `drafts/mrd.md` 可过，而 `quality-loop-verifier` 调用必被拒；③ 按 `quality-loop/SKILL.md` 格式传 `Artifact path:` 指向 `cal-bad-01` 或缺稿时在 0 token 下阻断；④ 中文 `| 固件 | 纳入 |` 报 `SA-P02`，5 列表格不误报 `VV-P03`，6 列无数字伪指标报 `VV-P03`；⑤ 既有 `2026-12-29-foo-bar` 不阻断新建 `slug: 'bar'`；⑥ `tier-a-ceo-init-and-delegate-cmo` 在 Lead `turn/end` 收口（不触发活子代理与 `web_search`），静默 `0 tok` 退出必留 trace。
- **硬不变量 / Seam / Out of Scope**：零 `as unknown as`；`HOST_TOOL_TIERS` 与注册工具双向闭合；零改 `vendor/dsh/`。公开 Seam = `defineCompanyHostTool` + `runQualityLoopLayer1Precheck` + `sdk-eval-driver` 隔离选项（抓越权/漏检/外网抖动，漏远侧真模型语义，单测 <3s）。Out of Scope：不改 `verdict-hash` 哈希算法、不删历史 `BUG-nnn`。
- **可执行验收**：`pnpm exec vitest run tests/host/shared/company-host-tool.spec.ts tests/host/commands/ tests/host/index/host-composition.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/lib/docs/quality-loop-precheck.spec.ts tests/tools/sdk-eval-driver-trace.spec.ts` + `pnpm typecheck`。

### `R4-W1` · 紧反馈环、遥测修复、`doc-budget` 解窒与规则去矛盾

- **Current -> Desired**：`--only` 预载全部 57 门、`notes:drift` 逐文件跑 git、`pre-push` Wave 1 串行、`escape-ledger` 误判 58/58 热卡与丢 FixBites、26/52 文档 ≤100B 余量、18 篇 `r2-w*` 活跃 Note 零 `docs/` 引用、`What 契约` 无门禁、5 处规则矛盾 → 单门 `--only` <0.3s、`notes:drift` <2s 且 100% 等价、`pre-push` Wave 1 并行 + docs-only 快通、`escape-ledger` 修正 Class-12 规则优先级与词域并从 `ledger.json` 回填冷卡 FixBites、扩宽窒息文档 headroom + 将强制 `notes/` 入链改为仅 `rejected` 或按域索引收束、封存无规则增量的 `r2-w*` 日志、`backlog-liveness` 检 `待落地` 卡必含 `## What 契约` 五字段、统一 5 处文档矛盾并删 `company-ui-change-definition` 裸行数 KPI。
- **失败路径 User Stories**：① 去掉 `run-gates.ts` 任意一行 `GATE_LOADERS` 入口时 `gate-wiring` 必红；② 热 UI 缺陷正文引用 `README` / `_backlog/bugs` 不再被误判为 Class 12；③ `待落地` 问题卡缺任一 `## What 契约` 字段即 `backlog-liveness` 红。
- **硬不变量 / Seam / Out of Scope**：门禁总数 ≤57（优先合并/退役重复散文门如 `ledger-participation` / `nav-count-claims` 历史句，不增第 58 门）；不破坏 `notes-archive-seal` append-only。Seam = `run-gates.ts` + `gate-wiring.ts` + `escape-ledger.ts` + `backlog-liveness.ts`（抓失速与激励失真，漏代码逻辑错）。Out of Scope：不回填历史已结旧卡。
- **可执行验收**：`pnpm exec vitest run tests/checks/ tests/tools/ && pnpm verify && pnpm notes:drift`（计时 <2s）。

### `R4-W2` · 深模块机械边界、`/cultivation` Codec、Zod 与真 `Replace, don't layer`

- **Current -> Desired**：`host/` 与 `lib/` 零环/域门禁、99.3% 测试深引内部实现、`mirror.spec.ts` 锁死镜像、`encodeCheckCommand` 零调用、`/cultivation` 12 子命令零 codec、49/59 裸 `JSON.parse`、HQ 存在渲染期 ref/路由不一致/5s 轮询与 188L `<Probe>`、`wave3-b/b2/c` 3,187L 疤痕测试、`readFileSync` 刮源码 → `src-layering.ts` 立即强锁三层零环 + 冻结 `host/`/`lib/` 跨子域边棘轮（只降不升），以 `cultivation` + `commands` 做 Strangler 深模块试点，接线 `encodeCheckCommand` 并落地对称 `/cultivation` codec（根除 `revoke` 反序），为 HTTP/`localStorage`/核心盘 JSON 补 Zod，修复 HQ 活隐患，松绑 `mirror.spec.ts` 与 `debt-ceiling.spec.ts` 脆性总和，将 HQ 疤痕与 `<Probe>` 真正替换进 `SlotTestRuntime` + `mulberry32` 不变量测试并清退 `readFileSync` 刮源码断言。
- **失败路径 User Stories**：① 在 `src/host/` 或 `src/lib/` 注入任意循环依赖或新增跨子域耦合边立即红；② `/cultivation revoke` 与 `localStorage` 损坏 JSON 走 codec/Zod fail-closed 且无损往返；③ multi-node 缺 `self` 时 `handleRevokeRule`/`handleVerifyRule` 不回落 `primaryId`；④ 重命名内部私有 helper 时公开 Seam 测试全绿。
- **硬不变量 / Seam / Out of Scope**：严禁为凑指标拆分薄文件；严禁在 `bug-graduation.json` 双通道挂账或只挂指针不删老测。Out of Scope：不一次性重写全部 103 份 `host/` 与 131 份 `client/`（遵循 Strangler 渐进）；不引 `fast-check`。
- **可执行验收**：`pnpm verify --only src-layering,guard-red-record && pnpm typecheck && pnpm lint && pnpm dup && pnpm test`。

### `R4-W3` · 宿主 `close_motion`、去内战提示词与真三层 Eval 闭环

- **Current -> Desired**：CEO 收口需手改 6 份文件 37 调用、6 角色提示词自相矛盾且漏 `productized` 路线、校准集未接 Layer-1 且坏稿卡通化、`cases.json` 缺独立 CMO/实质断言/反馈回流 → 新增宿主 `close_motion`（经强执 `defineCompanyHostTool`）与结构化草稿助手，一次性清理全部 6 角色 + 2 support preset 的内战/eval 泄漏/`productized` 死链/无用 `verdict-hash.mjs`，将 Layer-1 预检接入 `verifier-calibration-audit.ts` 并把 4 份卡通坏稿替换为隐蔽对抗 Layer-3 样本，修正 `cases.json` `coo` 路径矛盾与空 `minChars` 漏洞、补独立 CMO/非 CEO 题与 Layer-2 人工抽验清单，并打通反馈转 Eval 草稿管线；最后在人工在场预算内实跑 Tier-A 与 Tier-B。
- **失败路径 User Stories**：① 缺 `final.md` 或 `validate_deliverable` 未过时 `close_motion` 拒写终态；② `verifier-calibration-audit` 对机械坏稿报 Layer-1 零 token 拦截且不计入 LLM TPR；③ 占位稿与自曝矛盾稿均被拦。
- **硬不变量 / Seam / Out of Scope**：严守 `policy.md` §P3（三上限预算）；无真实 Key 时显式阻塞，绝不拿 mock 充当远侧真模型证据。Out of Scope：不开启无人值守长跑自动化；不改 `vendor/dsh/`。
- **可执行验收**：`pnpm exec tsx checks/lanes/preset.entry.ts` + `pnpm exec tsx checks/audit/verifier-calibration-audit.ts --self-test` + `pnpm exec vitest run tests/tools/behavior-eval-cases.spec.ts` + 人工在场 Tier-A / Tier-B 实跑报告。

## 三、8 项北极星退出度量（零裸行数/文件数代理 KPI）

1. **宿主工具防线闭合率**：`6/6` 全局工具经 `defineCompanyHostTool` 强执 `execute()`（`read-only` 沙箱零落盘率 **100%**）。
2. **Layer-1 生产预检触发率**：`quality-loop/SKILL.md` 模板下 `cal-bad-01/04/06/07/08` 拦截率 **5/5（0 token）**、`cal-good` 误杀 **0/9**。
3. **紧反馈环速度**：`pnpm verify --only doc-budget` **<0.3s**、`pnpm notes:drift` **<2s**、`pre-push` docs-only **<15s**。
4. **遥测诚实度**：`escape-ledger` 对 58 热 UI 缺陷误判 Class 12 归至真实基数，历史冷卡 FixBites 100% 回填。
5. **三层结构防线**：`src/{host,lib,client}/` 均强制 **0 环**，`host/`（≤247）与 `lib/`（≤64）跨子域耦合边棘轮上线。
6. **高危边界 Schema 化**：HTTP/`localStorage`/核心盘 JSON `JSON.parse` Zod 覆盖显著提升（重点清零网络与浏览器存储裸强转）；`/cultivation` 12/12 子命令对称 codec 闭环。
7. **测试替换实质**：`bug-graduation.json` 从 19 条实质扩张且覆盖 `host/`/`lib/`，零 188L `<Probe>` 式伪覆盖测，清零 `cultivation-command.spec` 11 处 `readFileSync` 刮源码。
8. **产品智能体实时表现**：离线 Tier-A 全绿且单试 **<20s**（Lead-only）；Tier-B 中文/英文 `ceo-no-ghostwriting-cmo{,-en}` 在 `Mb=0` 下实测对比 `pass^3`、`retryMasked` 与总工具调用显著收敛。

## 四、5 道 Frontier 决策（请拍板后升格 Issue + 启动 `/goal`）

1. **是否把 `R4-W0` 设为唯一前置解锁波次（强制修好 `defineCompanyHostTool` 真包裹、`validate_deliverable` 放开 CMO、Layer-1 五洞、Eval 离线隔离），然后按 W1 → W2 → W3 推进？** → *推荐：是。*
2. **`mirror.spec.ts` 与 `debt-ceiling.spec.ts` 松绑口径**：允许将 `tests/` 逐步从镜像内部目录迁向公开 Seam（保留 `mirror.spec.ts` 对新增域的检查但豁免深模块测试目录），并将 `debt-ceiling.spec.ts` 的 46 域绝对总和改为“单域底线 + 合并零回退”？ → *推荐：是。*
3. **门禁减法尺度**：在保持 `MAX_GATES ≤ 57` 下，是否合并/退役纯历史或本地跳过门禁（如将 `ledger-participation` 降为手动 `orient` 探针、`nav-count-claims` 剔除 2026-11 历史散文句）并把 `notes-supersession` 对 `implemented/` 的强链接压力改为按域或只强锁 `rejected/` 挂活 `docs/`？ → *推荐：是（严格保留 `rejected/` 活合同护栏）。*
4. **`doc-budget` 与活跃 `r2-w*` 施工日志**：是否一次性为 ≤100B 窒息的核心文档（`testing.md`、`data-model.md`、`presets.md` 等）核定合理留白（≤15% headroom），并封存那 18 篇 `docsRefs=0` 的 `r2-w*` 施工日志？ → *推荐：是。*
5. **产品侧 `close_motion` + `R4-W3` 真模型预算**：是否授权新增宿主工具 `close_motion`（归 `ceo-only` + 强执 `mutating: true`）并在 W3 收尾时划定人工在场 Tier-A/B 真模型验证预算（例如墙钟 ≤15 分钟、`concurrency=1`、按 `policy.md` §P3）？ → *推荐：是。*

## 五、升格后 `/goal` Objective 蓝本（符合 `docs/policy.md` §P1）

- **形态**：交付型（仅在用户拍板上述 5 题并升格 `R4-W0..W3` 四张 `待落地` Issue 卡后启动）。
- **节奏**：每波次一个独立垂直切片 commit + 必要 Note（仅可复用规则写 Note，纯重构免 Note），每波次结束跑最窄验收与并行 `Standards+Spec` 双轴盲审。
- **三类停止条件**：① 预算耗尽（单轮时间/调用上限）→ 自评收口汇报残项；② `R4-W0..W3` 四张授权卡全部落地且验收全绿 → 收口；③ 真卡住（需改动 `vendor/dsh/`、缺真模型 API Key、或连续两次验收红）→ 即刻拉停汇报证据与阻塞项，**绝不拿 mock 顶替远侧真模型证明，绝不以裸行数/文件数作 KPI**。
