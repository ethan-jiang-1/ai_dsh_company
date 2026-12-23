---
topic: 第三轮全仓找 bug 战役计划——RE-31 动态武器 × RE-51 契约，覆盖「第二轮修复回咬」+ 复发热点 + 冷区
intent: 消化两套经典测试手册后，对 2026-12-21 第二轮 28 张修复之后的 HEAD 排 W1–W12 探针矩阵并记实跑结论；目标 ≥20 张 P0/P1 独立根因缺陷卡，只报不修
---

# 第三轮找 bug 计划：修复回咬 × 复发热点 × 冷区纵深（2026-12-21）

> 状态：第三轮计划 + 实跑记录。前两轮（`BUG-773..796` 21 P1 + 3 P2；`BUG-868..896` 28 P0/P1）全部已修并归档；本轮只看**修复之后**的 HEAD（`2f7b8962`）。
>
> 方法来源（仓外）：`20-deliverables-classics-dynamic/re-31-dynamic-verification-weapons`（变异 / 差分蜕变 / PBT / Fuzzing / 特征测试 + 分诊工厂 + 反博弈）与 `20-deliverables-classics-craft/re-51-tests-as-data-and-constrained-dsls`（契约数据、双投影、三域保护、Runner 元验证、多 Runner）。本仓政策唯一家仍是 [docs/testing.md](../../../../docs/testing.md)。

## 0. 读后判断：第二轮已证明什么，本轮换什么打法

- **第二轮的高产根因**是「判官 vs 执行器」「host 计数 ↔ 派生 ↔ Hub」「同根因的兄弟路径」三类跨层分裂，外加 10 个门禁的 fail-open。第二轮结束后这 28 条根因的**修复本身**就是新的未测面：修复只堵了最小复现，相邻分支、新加的对称检查、新状态枚举（`failed` 等）都没被第三轮之前的测试覆盖。
- **本仓测试策略的盲区由 `escape-rate-audit` 自己给出**（2026-12-21 实跑，30 天窗）：`560` 已修卡 / `928` commits（60.34 bugs/100 commits）；**失败类 9「Client UI / 浏览器 / 布局」占 44.6%**，第 1 类「纯逻辑 / 数据变换」17.1%；`recurrence-hotspots` 166 个模块（≥3 张卡/30 天）——最高 `company-hq.tsx` 63、`locales.ts` 55、`client/index.ts` 51、`styles.ts` 44、`cultivation.ts` 38、`src/index.ts` 28、`AttentionTab` 24、`attention-history` 22、`attention.ts` 22、`workspace-fence-rules` 19、`compliance-guards` 17、`workspace-text` 16。
- **覆盖率高不等于抓得到 bug**：`coverage-baseline` 里 211 个 src 文件绝大多数 88–100% 行覆盖，仍然 30 天出 560 张卡。边际收益不在「再补一条例证单测」，而在**没有独立 Oracle 的解析/投影/状态机/派发面**：`lib/docs/*` 的 PRD/需求判据、`host/ledger/*` 的计数与排序、`host/delegation/*` 的守卫、`lib/presence/attention` 的派生、`client/ux/*` 的渲染派生。
- **第二轮的 P2 候选**（18 条，见 round2 plan §6 末）是现成的「低垂果实」：当时未入卡不是未确认，而是不够 P0/P1 的阈值。本轮要逐条复验，能升 P1 的入卡，不能的就留在 P2 备查。
- **RE-31 的「变异考测试」本轮要有针对性**：第二轮修了 28 个守卫、加了大量 `// 负例留证` 断言。手改 5–10 个新守卫看 spec 是否真红；存活变异体 = 盲区，回源码找真 bug（不单独计卡）。
- **RE-51 的「三域保护」提醒**：本轮只报不修，不动生产代码；新卡只写 `_backlog/bugs/`。研究材料与临时探针住 `runtime/tmp/round3/`（gitignored）。
- **不能照搬**：外部 DSL / 审批快照对本仓 TS 协议层是负资产；LLM-as-Judge 不用于逻辑判定；真模型/真浏览器只作发现雷达，不进本轮主战场；`vendor/dsh/` 零字节只读。

## 1. 本轮目标与硬规矩

1. **只找不修**：确认缺陷按 `_backlog/bugs/` 模板立卡（`status: 调查中`），不翻 `修复就绪`、不改生产代码。
2. **≥20 张 P0/P1 独立根因卡**：每张有可复跑红复现（围栏/行内 code）、真实输出、根因代码行、同类排查、失败类。P2 只记录不凑数。
3. **一根因一卡**：同根因多症状写进「同类排查」，不拆卡。
4. **先可复现再谈根因**：根因必须有代码引用/对照实验/真运行时读数；未确认的留作假设。
5. **不重复上轮**：先查 `_backlog/_archive/fixed_bugs/` 的 `BUG-773..896`（以及更早的卡），同一根因不得重复入账。
6. **收尾**跑 `pnpm verify`，确保 `backlog-liveness`、Next BUG ID 水位、md-links 全绿。

## 2. 本轮四个杠杆（优先级从高到低）

| 杠杆 | 为什么 | 怎么打 |
|---|---|---|
| **L1 修复回咬** | 28 张卡刚修，修法只过最小复现；相邻分支/新枚举/新对称检查没人测 | 逐条读 round2 修复 diff（`git show`），对新增分支做边界枚举与反向输入；找「修 A 引入 B」「只堵一个入口」 |
| **L2 复发热点** | escape-rate 给出 166 个 ≥3 卡/30 天模块；历史复发 = 仍可能有未堵的同类分支 | 从 top 15 文件取同一不变量（计数/上限/去重/派生/越权）扫兄弟路径；对照 `fixed_bugs` 找「同根因的另一个入口」 |
| **L3 冷区纵深** | 前两轮没深挖：docs 判据、ledger、delegation、cultivation、presence、client 派生 | 用差分/蜕变/PBT 打这些模块的纯函数 + 真文件；按文件大小与历史卡密度选点 |
| **L4 上轮 P2 候选** | 18 条已观察、未入卡；复验后部分可升 P1 | 逐条复跑，量影响面；确认根因与代码行 |
| **L5 守卫变异** | 第二轮新守卫是否真咬 | 手改新守卫看 spec 是否红；存活→回源码找真 bug |

## 3. 本轮 W1–W12 探针矩阵（`待跑` → 实跑回填）

| 波 | 被测面 | 探针示例（不是全部） | 红判据 / 产出 |
|---|---|---|---|
| **W1** | 第二轮修复回咬：`git show 01c44e9f..e3c3eeca` 的 28 条修复 | 新 `splitPathSegments` 的平台分派边界；epoch/recover 新分支；`failed` 新状态在 UI/locale/计数里的落点；`blockedCodes` 新判据；新 gate 的 `--only`/窗口；`viewerSeats` 的 remote 新分支 | 修 A 引入 B、只堵最小复现 |
| **W2** | docs 判据：`lib/docs/requirements-check.ts`、`prd-check.ts`、`markdown-shape-core.ts`、`delivery-check.ts`；`host/commands/prd-gate.ts`、`prd-command.ts`、`req-command.ts`、`deliverable-path.ts`、`deliverables-command.ts`、`delivery-command.ts`、`content-id.ts` | 判据只读类型化字段？空/缺失/异常类型；大小写/全角/换行/标点；`../` 与绝对路径；PRD/需求编号边界；gate 的 skip 条件；跨文件计数 | 假绿/误判/路径逃逸/静默跳过 |
| **W3** | ledger / accounting：`host/ledger/*`、`lib/accounting/*`、`lib/deliverables/*` | catalog 计数 ↔ presented-ledger ↔ UI 派生对拍；空集/重复/排序/水位/归档过滤；`presented-domain` 与 `presented-ledger` 两投影一致 | 计数少算/多算、展示错、丢记录 |
| **W4** | cultivation：`host/cultivation/*`（cultivation.ts 1815 行、storage 657、context-read）、`lib/cultivation/*`、client cultivation | 记录状态机、revoke journal、上下文窗口、storage 读写、scope 回落；同一记录的 host ↔ client 投影 | 越权/丢记录/错判/上限 |
| **W5** | delegation：`host/delegation/*`（compliance-guards 744、company-session-pulse 942、subagent-retry 437…）、`lib/delegation/*` | 守卫的路径/参数归一化；team-seat-guard 与 duty-tool-guard 的交叉；no-progress-gate 的计数；subagent-retry 的深度；pulse 的窗口 | 守卫绕过/停写闸漏/重试失控 |
| **W6** | presence / attention：`lib/presence/*`（attention 616、presence 659）、`client/contract/attention-*`、`client/tabs/AttentionTab.tsx` | 四桶派生 ↔ host 计数；stream 截断；pending 去重；history 的读回/分页；question/approval 解析 | 角标错、漏项、重复、跨席泄漏 |
| **W7** | client UX：`client/ux/company-hq.tsx`（2872）、`company-resources.tsx`（1512）、`board-decision-card.tsx`、`signoff-card.tsx`、`inline-coaching-overlay.tsx`、`client/index.ts`、`locales.ts` | 静态渲染的边界输入（空/超大/缺字段/重复/中英）；条件渲染分支；locale 成对；点按 handler 的守卫；两投影对拍 | 白屏/错显/漏显/注入/文案死键 |
| **W8** | runtime / startup / workspace：`host/run-bundle/*`、`host/startup/*`、`host/workspace/*`、`host/prompt/*`、`host/index*`、`packages/company-pack/src/index.ts` | bootstrap 的 bundle 形状与 manifest；workspace 解析；启动 watch 的 dispose；host 注册/卸载；prompt 注入 | 假绿启动、泄漏、丢状态 |
| **W9** | repo tools / gates / release：`tools/repo/*`、`tools/lib/repo/*`、`tools/lib/release/*`、`checks/*`、`tools/deploy/*`、`tools/dev/*` | 上轮修过的 gate 的新相邻分支；`--only`/窗口/正则锚；release 形状；deploy 轮换/备份；`script-index` 等 | 门禁 fail-open、发布假绿 |
| **W10** | 上轮 P2 候选 18 条 | 逐条复跑并量影响面（`boundCollaborationInbox` 字节预算、`projectContextSessions` 孙代、`withCredentialsLockSync` 死 PID、`scrubDevPaths` 未闭合、`spec-duplicates` 只扫 .spec.ts、`unblockCompanyWrites` 无主锁、`kb/interface.md` 伪造、`deriveFourBuckets` 双计、DutyShell abort、docker path filter、blank mainView、StartupOptionsWatch 泄漏…） | 升 P1 的入卡；P2 留备查 |
| **W11** | 守卫变异自检 | 对 round2 新守卫（`splitPathSegments`、`blockedCodes`、`failed` 状态、gate 修复）手改看 spec 是否红 | 盲区清单 → 回源码找真 bug |
| **W12** | 收口 | 去重 → 聚类 → `pnpm verify` → 写研究记录 → 报告（不修） | 批次表 + 最终报告 |

## 4. 执行顺序与预算

1. **W1 回咬 + W10 P2 候选**（成本最低，现成线索）→ 同时派 8 个域侦察（docs / ledger / cultivation / delegation / presence / client / runtime / tools）。
2. 每域先读该域历史卡（`_backlog/_archive/fixed_bugs/` 按文件 grep）避免重复；用真文件/真存储/纯函数直接跑（`node --import tsx/esm` 或 `pnpm exec tsx`）。
3. 候选必须**我复跑一次**再入卡；研究记录写实跑结果，不写「预计」。
4. 每 2–3 波 `pnpm verify`；入卡前查重（`_backlog/_archive/fixed_bugs/` 与 `_backlog/bugs/`）。
5. 预算：8 个并行域侦察 + 1 轮补漏 + 收口。真 Docker / 真浏览器 / 真模型按成本后置。

## 5. 定级口径（本轮）

- **P0**：安全围栏/写闸/权威文件被绕过；凭据或私有数据泄漏；测试环境不可信；发布产物/发布门禁假绿导致坏包。
- **P1**：用户可见的数据丢失/错投、越权读、隐私泄漏、真实工作流走不通、状态不可恢复、默认开/静默失效。
- **P2**：有替代路径、影响范围小的边界/文案/显示问题。**只有 P0/P1 计入 20+ 目标。**
- 所有实跑确认的卡写进 `_backlog/bugs/`（Next BUG ID 从 897 起），最终按根因聚类给出批次表。

## 6. 本轮实跑记录（2026-12-21）

**结果：入账 29 张独立根因缺陷卡（BUG-897..925；20 P1 + 9 P2），全部 `status: 调查中`、只报不修；`pnpm verify` ALL PASS；29 张卡的 `## 复现` 命令逐条实跑过（rc=0）并回填真实输出。**

- 已跑：8 个域并行侦察（docs / ledger / cultivation / delegation / presence / client-ux / client-contract / runtime-tools）+ 主 agent 复核；**上轮 18 条 P2 候选逐条复验**；round2 28 张修复的 diff 回咬；真 HubStore + 真 HTTP server + 真文件/临时目录。
- 入账 20 P1：897（archive 审计 true 被 dirVeto 吞）、898（lead pulse 缺 merge）、899（follow 快照 hasMore 丢）、900（layers 两套分词）、901（source 引号两判据分裂）、907（credentials stale lock 不接管）、909（scrubDevPaths fail-open）、910（spec-duplicates 只扫 .spec.ts）、918（workspace 在 DSH_HOME 内 → 模型可写 host 权威 methods/identity）、919（restoreRecordFile 绕过写闸）、920（company-node-certification malformed credentials 泄 API key 行）、921（Hub consult provider 默认 120s 超时 cancel 30 分钟值班回合）、922（子代理主视图 AttentionTab 用 leadId 建待办 → 重复 + 错跳）、923（dist-freshness 缺 manualSha256 跳过手册校验并印假绿）、924（safeCompanyWorkspaceId preferred 分支不查 duty path → duty-workspace 的 workspaceId 被放行）、925（fix-evidence INLINE_EVAL_FLAG 黑名单漏 --version）；另有 902、906、908、911 四张在复核可达性/定级口径后从 P2 重定为 P1（见各卡「复核定级」注）。
- 9 P2：903、904、905、912、913、914、915、916、917（逐张见 [_backlog/bugs/README.md](../../../bugs/README.md) 活跃清单）。
- 未确认/未入卡：各域报告 `runtime/tmp/round3/round3-*.md` 与补猎报告 `runtime/tmp/round3b/r3b-*.md`（gitignored，本轮素材）；低置信线索留报告，不凑数。
- 补猎（goal round 1）：4 个窄域子代理（client-hq / attention / cultivation / provider）；确认 P1 3 条（919 写闸绕过、921 provider 超时、922 AttentionTab 跳转），主 agent 另确认 918（DSH_HOME 反向包含）与 920（BUG-881 同类泄漏）。client-hq 0 条。
- 补猎（goal round 2）：4 个窄域子代理（client-tabs / gates / runtime / presence）；gates 确认 923（dist-freshness manualSha256 假绿），client-tabs 的 safeCompanyWorkspaceId 候选经主 agent 定级为 924（P1）。runtime/presence 0 条 P1。
- 没打穿：`pnpm test` 4404/4404 绿、`pnpm verify` 绿（无 round2 修复回归）；`hub-store` / HTTP / fence 路径面本轮未再找到新洞。
- 未跑（本轮不宣称）：真 Docker / 真浏览器 / 真模型。

### 根因聚类（建议批次，不修）

| 组 | 卡 | 共同根因 | 建议顺序 |
|---|---|---|---|
| A · 第二轮修复回咬 | BUG-897、BUG-905 | BUG-887 的 archive 早退跳过 dirVeto 清理；BUG-892 的 pickSelfSeatSession 收紧丢掉 cwd 缺失支 | 1 |
| B · 第二轮 P2 候选升格（预算 / 计数 / 派生 / 锁） | BUG-903、BUG-904、BUG-906、BUG-908、BUG-912、BUG-913、BUG-916、BUG-917、BUG-907 | 上轮「未入卡备查」的 18 条里，实跑确认 9 条；多为边界/生命周期，根因互不相同 | 2 |
| C · 文档判据双投影分裂 | BUG-900、BUG-901、BUG-902、BUG-914、BUG-915 | `requirements-check` / `prd-check` / `delivery-check` 各自一套分词/引号/枚举/路径判据 | 3 |
| D · 工具 / 门禁边界 | BUG-909、BUG-910、BUG-911 | 门禁扫描全集或判据 fail-open（未闭合注释、只扫 .spec.ts、漏直接依赖） | 4 |
| E · 写闸 / 权威 / 凭据（补猎） | BUG-918、BUG-919、BUG-920 | workspace 落点校验漏反向包含；cultivation 唯一漏闸的写 helper；BUG-881 同类凭据泄漏漏网 | 1 |
| F · 补猎：预算与注意力投影 | BUG-921、BUG-922 | provider 120s 默认超时 vs duty 30min 预算；subagent 主视图 pendingAsks 的 jumpTo 用 leadId | 2 |

> 备注：每张卡各自有独立 `## 复现`（可复跑）与 `## 根因与证据`；这里只是聚类建议，不代表已授权修复。

### 未入卡的低置信候选（备查，不凑数）

- 各域报告里有 6–10 条未确认线索（`runtime/tmp/round3/round3-{docs,cultivation,delegation,runtime,clientux,regression,ledger}.md`），例如 `validateCompanyHome` 未拒 workspace 位于 DSH_HOME 之内、`hub-docs` 无基线 tombstone 重建用 mtime 比较、`persistSyncedBaselines` 忽略 writeTextInside false、`hub-seat-sync` 读-await-写无锁、`subagent-retry` 对 string depth 抛 TypeError 等。
- 这些没有一条走完「可复跑红 + 真实输出 + 根因行号」的入卡门槛；后续要收，先按报告里的复跑思路实跑。
