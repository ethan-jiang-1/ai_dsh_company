---
topic: 提交时质量——三轮逃逸解剖、遗漏型缺陷归因与「第一下防住 bug」四层机械体系
intent: 回答「三轮之后如何让代码首次提交就高质量、不靠事后大扫荡抓 bug」：第三轮 29 张卡逐张反证原方案，定案四层前移杠杆、度量校准与落地路径
---

# 提交时质量：把防线前移到「首次提交」的四层体系（2026-12-21 复核定稿）

> 只读分析与方案依据；实施授权见产出问题卡 [2026-12-21-first-shot-commit-quality-system.md](../../settled_issues/2026-12-21-first-shot-commit-quality-system.md)。数据来自本仓 HEAD 的 `escape-rate-audit`、第三轮 29 张缺陷修复记录（`BUG-897..925`）、`checks/lib/company-static-audit.ts`、`checks/lib/static-audit-baselines.json` 与 `checks/pre-push-surfaces.ts`。

## 0. 一句话结论（复核翻案）

三轮 81 张卡（24 → 28 → 29）发生在 4430 条单测、58/58 封顶门禁、98% 中位覆盖率与 7/7 回退必红的基础上。**初版研究判断出“覆盖率 ≠ 防逃逸”是对的，但开出的头号药方（`diff 变异 + 归档回退必红 + 13 大类二次复发棘轮`）瞄错了靶**：拿第三轮 29 张真卡逐张回测首次引入提交，**27–28 张都是「遗漏型缺陷（Faults of Omission）」或「跨边界漂移」**——没写出来的枚举分支、没调用的写闸、绕过唯一原语的第三处凭据解析、adapter 顺手丢掉的 `hasMore`，**变异已写代码永远测不出来（拦截率 0–1/29 < 4%）**，而“归档回退必红”只在事后修完 bug 时触发，对新功能首次提交作用为零。

要让**第一下写代码就防住 bug**，必须破除「AI 同上下文自写自测」的结构性盲区，把防线压进四层：**① 编译期穷尽与单一源（0ms 阻断遗漏）→ ② 构造期能力垄断与 R1/R5 静态审计升级（~2s，0 新增 gate）→ ③ 四类高危面首写即立不变量/差分测试（不等第二次复发）→ ④ Feature 切片合入前的 5 分钟只读对抗盲审（6 项遗漏清单）+ 失真指标校准**。

## 1. 三轮事实与初版方案的五个硬伤

| | 第一轮 | 第二轮 | 第三轮 | 合计 |
|---|---:|---:|---:|---:|
| 缺陷卡 | 24（21 P1 + 3 P2） | 28（2 P0 + 26 P1） | 29（20 P1 + 9 P2） | **81**（69 P0/P1 + 12 P2） |

1. **「回退必红 + diff 变异」对首次引入提交几乎无效**：本轮人工回退 7 批 src 已 7/7 变红，说明“守卫咬不咬人”并非瓶颈；把 diff 变异放回第三轮 29 张卡首次引入的 commit，拦截率仅 0–1/29（你无法变异根本没写的 `assertCompanyWritesAllowed()` 或漏掉的 `'sent'` 状态）。
2. **「失败类闭环」绑在 bug 卡归档 + 13 大类过粗**：写新功能（155 个 feature commits）时根本没有 bug 卡；且 Class 9（258 张）/ Class 1（104 张）粒度太粗，按“大类第二次”强索 generator 只会催生凑数测试或 waiver 泛滥。另 `tests/CENSUS.generated.md` 的 `24/1/1` 只统计了 20 条 smoke lane + 6 条 probe，未计入 `tests/` 已有 property/matrix/generator 与 `company-static-audit` R1–R5。
3. **失真仪表盘导致「171 hotspot 全面加税」不可行**：`escape-rate-audit` 按 `opened` 计，把集中深挖出的历史存量混入近期提交，给出 `61.55 bugs/100 commits`（测的是发现率而非注入率）；`recurrence-hotspots = 171` 覆盖了全仓 80%+ 插桩文件（共 ~211 个），按全量 hotspot 加税等于每次改代码都开 waiver。
4. **把 diff 变异塞进 `pre-push` 违背 P3 与 BUG-407**：TS + Vitest 逐变异冷启与等价变异体误报会摧毁已压至 15–30s 的秒级 `pre-push` 安全网。
5. **漏掉核心机制根因**：AI Agent 同上下文自写代码 + 自写单测，作者脑中漏掉的边界，其自写单测必然同步漏掉；仅靠“已写代码 ↔ 自写单测”的覆盖率或变异分永远无法闭合。

## 2. 第三轮 29 张真卡的「第一下拦截」实证重算（29/29 全映射）

| 第一下就能拦住的层 | 第三轮对应卡 | 数量 / 占比 | 成本 |
|---|---|---:|---|
| **① 编译期穷尽 & 品牌/单一源** | `BUG-917`（`isTerminal` 漏 `'sent'` → `Record<HubMessageState, boolean>`）、`BUG-903`（`boundCollaborationInbox` 漏字段 → `Record<keyof CollaborationInboxSnapshot, 'meta' \| 'evictable'>`）、`BUG-922`（`leadId`/`sessionId` 串参）、`BUG-914`（YAML 假定对象）、`BUG-902`（枚举混用）、`BUG-921`（双 timeout 常量）、`BUG-910`（手写测试后缀）、`BUG-911`（手抄容器依赖） | **8 / 29 (28%)** | 0ms（`tsc`） |
| **② 构造期垄断 + 升级既有 R1/R5**（0 新增 gate） | `BUG-899`（adapter 丢 `hasMore` → R1 `must-use-boundary`）、`BUG-919`（`hostDirectFsAllowlist` 裸写漏写闸 → 写能力收口）、`BUG-920`（第三处裸读凭据 → R5 凭据单口垄断）、`BUG-900`/`901`（双份文档列表解析）、`BUG-915`（裸路径判据）、`BUG-909`（注释正则）、`BUG-925`（黑名单漏 flag → 白名单） | **8 / 29 (28%)** | ~2s（`pnpm lint`） |
| **③ 四类高危面首写不变量 / 差分** | `BUG-897`（账本 `presented=true ⇒ !isVetoed`）、`BUG-898`（`merge(live, summary)` 单调性）、`BUG-904`（四桶守恒无重复）、`BUG-908`（多 Hub 隔离）、`BUG-912`（早退清 watcher）、`BUG-913`（祖先链传递+防环）、`BUG-916`（aborted 零副作用）、`BUG-918`（路径重叠对称）、`BUG-924`（duty path 永不放行） | **9 / 29 (31%)** | 毫秒级（`pnpm test`） |
| **④ 切片合入前只读对抗盲审**（6 项遗漏清单） | `BUG-905`（`cwd === undefined`）、`BUG-906`（blank `mainView` 丢 `cwd`）、`BUG-907`（死 PID stale lock）、`BUG-923`（`manual` XOR `manualSha256` 半态） | **4 / 29 (14%)** | 切片级数分钟 |

合计：**86%（25/29）可在首次提交前被机械防住，余 14%（4/29）由小切片合入前的定向盲审兜住**。

## 3. 外部证据与本仓边界的校准

- **Mutation testing 的真实定位**：[mutago](https://pkg.go.dev/github.com/quality-gates/mutago/v2)、[irradiate](https://pypi.org/project/irradiate/) 与 [OracleForge](https://ieeexplore.ieee.org/document/11794698) 证明变异分析适合检查核心原语断言强度，但 [ACM 可复现研究](https://dl.acm.org/doi/10.1145/3832093) 指出 LLM 测试的覆盖/变异分与真实检错弱相关 → 变异体只留 weekly / `generative.e2e.ts` 关键原语，**不进 `pre-push`**。
- **LLM review 的正确用法**：[MCR-Bench](https://aclanthology.org/2026.emnlp-industry.156/) 显示泛泛 LLM review 召回低，[2026-11 执行验证研究](https://zenodo.org/records/23874137) 指出应输出可运行反例而非口头判决 → 盲审必须**限定 6 项遗漏清单、只产出具体反例输入并当场变红测**。
- **Property / Differential**：[Rex Black 2026 白皮书](https://rexblack.com/resources/writing/property-based-and-random-input-testing) 支持用低成本性质/差分测试补齐 example 盲区 → 触发点前移到**四类高危面的首次实现**，不等二次复发。
- **硬约束**：`checks/gates/` 已 **58/58 封顶**（`docs/policy.md` §P2），所有新静态护栏一律装入既有 `checks/lib/company-static-audit.ts`（`pnpm lint`），**零新增 gate 文件**；`vendor/dsh/` 严格零字节只读。

## 4. 四层落地方案（定案）

1. **编译期穷尽与单一源（0ms）**：状态枚举/结构体字段分发用 `Record<Union, ...>` / `satisfies Record<keyof T, ...>`（先落 `hub-server.ts` `HUB_MESSAGE_TERMINAL_STATE` 与 `collaboration-inbox.ts` `INBOX_FIELD_EVICTION_POLICY`）；易混 ID 边界推进名义化或显式命名参数；派生清单禁手抄。
2. **既有 `company-static-audit.ts` R1/R5 升级（0 新增 gate）**：
   - **R1 `must-use-boundary`**：纳入带 `hasMore` 的流式历史帧/快照边界（如 `SessionFollowSnapshot` / `TeamStreamHistoryFrame`），封杀 adapter/consumer 丢截断标记；
   - **R5 `no-raw-credentials-parse`**：全仓（`packages/`、`tools/`、`checks/`、`probes/`）禁止除唯一 owner `tools/lib/dev/rotate-seats.ts` 之外任何模块直接读并解析 `.credentials.yaml`，彻底消灭凭据泄漏的第 N 个调用点；
   - **R5 写闸演进**：保持 `hostDirectFsAllowlist` 只降不升（新文件 0 豁免），后续触及 allowlist 写函数时优先迁走裸写。
3. **四类高危面「首写不变量契约」**：写进 `docs/guides/dev-loop.md` §3（设计四问），首次编写或改写以下四面时同 diff 必带 1 条对应不变量/差分测试，并先落本轮跨层不变量套（文档解析三方对拍、协作收件箱全字段驱逐与四桶守恒、Hub 终态与多 Hub 隔离、workspace/duty-path 安全不变量）：
   - ① 状态机 / 账本 / 生命周期；② 双投影 / 适配器 / 解析器；③ 写闸 / 路径围栏 / 权限边界；④ 多端 / 多 Hub / 并发去重。
4. **Feature 切片合入前只读对抗盲审 + 度量校准**：
   - `docs/policy.md` §P5 盲审范围扩至「新 feature 切片与高危四面合入前」，专查 **6 项遗漏清单**（遗漏分支/半态、早退清理、兄弟调用点、边界丢字段、多实体串扰、同态假强测），只产反例不打分；
   - `tools/lib/repo/escape-ledger.ts` 与 `checks/audit/escape-rate-audit.ts` 升级：明确区分「窗口发现率」与「跨日多波次真复发（distinct-day recurrence）」，输出 **Top 10 结构债清单（`structural-debt-top`）** 替代 171 文件噪音墙。

## 5. 明确不做的事（写进 `notes/rejected/` 防复提）

- 不把 diff-mutation 塞进 `pre-push`（违背 P3 / BUG-407 秒级预算，且对遗漏型缺陷拦截率 < 4%）。
- 不把「归档前自动回退重跑」当第一优先门禁（仅事后触发、7/7 本已变红，不提升首次提交质量）。
- 不按 13 大类粗桶对所有修复强制索要 generator，也不对 171 个文件一刀切加税。
- 不新增 `checks/gates/` 文件（严守 58/58 封顶），不设 coverage / mutation 100% KPI。
