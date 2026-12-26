---
topic: deep-modules-and-layout-harvest
intent: 按 02 包 hotspot-architecture-scan 协议对本仓变更热点做只读巡检，交付 6 字段候选与唯一 Top recommendation
---

# Hotspot Architecture Scan（2026-12-26，只读）

> 方法来源：`02-deep-modules-and-layout/hotspot-architecture-scan.md`。无指定 Spec → 用 2026-11-01 起的 `git log` 变更热点限域；两个 **fresh-context 只读子代理**（client 侧 / host-lib 侧）各凭认知摩擦走读后，由本页汇总。**未改生产代码，未替用户选择。**
> 基线 = HEAD `ebd9318d`。churn 数据 = `git log --since=2026-11-01 --name-only -- packages/company-pack/src`（[import-graph-audit.ts](experiments/import-graph-audit.ts) 末尾同源）。

## 0 · 热点窗口与已避开项

churn 前列（次数）：`client/locales.ts` 98 · `client/index.ts` 89 · `src/index.ts` 86 · `client/ux/company-hq.tsx` 75 · `host/cultivation/cultivation.ts` 66 · `client/ui/styles.ts` 51（已删）· `client/tabs/AttentionTab.tsx` 44 · `client/tabs/company-tabs.tsx` 39 · `host/ledger/presented-ledger.ts` 37 · `src/README.md` 37 · `host/run-bundle/bootstrap.ts` 32 · `client/cultivation/CultivationCompose.tsx` 32 · `client/cultivation/CultivationBoardSections.tsx` 31 · `host/delegation/compliance-guards.ts` 29 · `client/ux/company-resources.tsx` 29 · `client/ux/register-s3-ux.ts` 29 · `client/tabs/company-panels.tsx` 29 · `client/startup/StrategyPanel.tsx` 28 · `host/commands/req-command.ts` 28 · `lib/presence/attention.ts` 28。

已按 L1 已认领的残余避开、不重复推荐：`company-hq.tsx` 四空间残余与 `cultivation.ts` 剩余编排（[2026-12-23 L1 Note](../../../notes/implemented/architecture/2026-12-23-l1-structural-subtraction-and-legacy-deletion.md) 已明写「诚实边界」）。也排除了明显不合格的：`host/fs/safe-file.ts` 单行包装族（R5 门禁的 fs seam，删了复杂度不会消失）、`company-root.ts` 的 workspace 与 `*At` 变体（语义不同且是物理安全唯一层）、`workspace-fence` 的 cwd 口径（设计如此）、`lib/presence/attention.ts`（selector 身份各异）、`catalog-state.ts` 的少量重复校验（量小且分类有用）。

## 候选总表

| id | 候选 | Strength | 形态 |
|---|---|---|---|
| **H1** | Host 工具守卫装配 seam | **Strong** | 深化（唯一 Top） |
| C2 | 五只旧页签只剩测试消费者 | Strong | 删除 |
| H2 | 旧 workspace 文件账本状态机仍在 | Strong | 删除 |
| C1 | 跨会话待办历史三套扫描规则 | Worth exploring | 深化 |
| C3 | 资源页签手动刷新状态机仍两份 | Worth exploring | 深化 |
| H3 | 账本写后的派生链没有 owner | Worth exploring | 深化 |

六条都过了 Deletion Test：删掉/合并后，复杂度不是消失（= pass-through，该直接删），而是 **会散回多个调用方**（= 配存在）或可以 **真正删掉**。

---

## H1 · Host 工具守卫装配 seam（**Top recommendation**）

- **Files**：`host/commands/prd-gate.ts:819-831` · `host/delegation/duty-tool-guard.ts:83-106` · `host/fs/workspace-fence.ts:371-384` · `host/delegation/compliance-guards.ts:845-848` · `host/delegation/team-seat-guard.ts:43-46` · `host/delegation/tool-diet.ts:113-116,153-166` · `host/company-node/duty-agent.ts:181` · 已有可复用的 `host/shared/cordis-introspect.ts:13-23` · 测试侧的假工具面 `tests/host/fs/workspace-fence-guard-edges.spec.ts:28-86`
- **Problem**：**7 个注册点各自重写同一份 Cordis 协议**：怎样从 ctx/scope 拿 `tools`、优先同步 `tools.guard()` 还是退 `tools` 的 `pre-execute` 钩子、disposer 交给谁、用哪套 `{name,arguments,agent}` 窄型（4 种同形定义）。行为也已经分化：prd-gate / duty 有 fallback，team-seat / compliance 只有 guard；有的包 `ctx.effect`，有的不；fence 还要异步 `schedule` 检查单独 `prepend` 一个 pre-execute。要回答「这条守卫是同步的吗、何时卸载」，必须读 5 个文件；DSH tools 合同一改要改 7 处；每个 spec 都造一套假工具面。
- **Solution**：一个 host 守卫装配 module 拥有：服务发现（可直接用 `cordis-introspect` 的 `cordisGetService`）、guard 优先 + pre-execute 退路、`effect` / disposer 生命周期、统一调用载荷窄化。各守卫只留领域 predicate、拒绝文案与按 agent 挂载决策；fence 的异步 schedule 归属检查仍是它自己的规则（继续在 pre-execute 槽里）。
- **Benefits**：locality——注册协议、HMR 与失败语义只住一处；leverage——7 个注册点；测试共用一套假工具面，守卫 spec 回到只测 predicate；DSH 接口变更改一处。**Deletion test**：删掉这个装配 module，协议会散回 7 个调用方，不是 pass-through。
- **Before → After**:

  ```text
  Before: 7 × { ctx.get('tools') → guard?guard():pre-execute → 自理 dispose → 各造窄型 }
  After : 7 × predicate → 1 个 attach module → Cordis guard/pre-execute
  ```
- **Strength**：**Strong**（这是唯一的 Top；下面三个 Strong 的两条是纯删除）

## C2 · 五只旧页签只剩测试消费者（Strong）

- **Files**：`client/tabs/company-tabs.tsx:69,101,191,315,329`（`BoardTab` / `DagTab` / `PresenceTab` / `BudgetTab` / `TasksTab`）· `client/tabs/company-tab-registration.ts:82-126`（生产只注册 ops / archive 两个聚合页签）· `client/tabs/live-matter-desk.tsx:37`（生产只从 `company-tabs.tsx` 取 `boardRoleLabel`）· `tests/client/tabs/company-tabs-body.spec.ts:17-18`
- **Problem**：两页签汇流后，生产没有任何调用方 import 这五个旧 `*Tab` 组件；只有测试仍在 import 并把它们钉成「可用面」。它们还牵扯只被它们使用的 `PresencePanel` / `BudgetPanel` 与整个 `TasksPanel`。**读代码时说不清哪份是活的**；UI 修改还会照着「九页签」旧接口复制到死面上（如 `historyTruncated` 同时改活/死两处）。
- **Solution**：纯删除五个 tab 体及其专属 props / type、只被它们用的面板与测试；`boardRoleLabel` 移给唯一活消费者（`live-matter-desk.tsx`）或留一个极小 helper。不留 deprecated 导出、不造替代抽象。
- **Benefits**：Deletion Test = **删掉复杂度直接消失**（无调用方要接回）；同时删掉复制的 UI 修改义务与那一大段 spec。
- **Before → After**：

  ```text
  Before: TAB_REGISTRATIONS → ops/archive → live UI
          tests only → 5 legacy tabs → PresencePanel/BudgetPanel/TasksPanel
  After : TAB_REGISTRATIONS → ops/archive → live UI
          (legacy tabs gone)
  ```
- **Strength**：**Strong**（属于 legacy deletion，而非 deep-module 深化；与「深模块」主题无关但实测最便宜）

## H2 · 旧 workspace 文件账本状态机仍在（Strong）

- **Files**：`host/ledger/presented-ledger.ts:46-57,86-88,185-215,263-280,428-456` · `host/ledger/presented-domain.ts:245-308` · `host/ledger/catalog.ts:34,41-44,196-210` · `index.ts:75,435-443,585-602` · `tests/host/ledger/catalog.spec.ts` · [v3 Note](../../../notes/implemented/architecture/2026-11-01-plugin-as-product-v3-native-entry.md)（「旧 `kb/deliverables-presented.json` 不读不迁」）
- **Problem**：同一账本有两套状态机。`presented-domain.ts` 的 store（domain 或 host-only 文件）是 v3 唯一生产读写口（`index.ts` 与 `deliverables-command` 都只传它）；`presented-ledger.ts` 仍留 workspace 文件账本的 read/write/ensure/record/setAudit 整族，且 `catalog.ts:210` 未传 ledger 时默认读它、`catalog.ts:41-44` 还整族 re-export。**生产侧只有这个未触达的回退**（`index.ts` 的调用都传 ledger）；十余处测试仍走 `setPresentedAudit`。读代码时不知道谁是权威；规则容易只修新路（旧路连 lang 都没有）。
- **Solution**：删掉整族 workspace 文件账本 API 与 `regenerateCatalog` 的隐式 ledger 默认；`presented-ledger.ts` 只留纯 merge / observe / audit 规则，唯一 I/O seam 是 `PresentedLedgerStore`。测试改走 `applyAuditToLedger` 或 store fake；同步删 carrier registry 的 `presented.write`。
- **Benefits**：去掉约 110 行重复状态机与整族入口；presented 语义只一处，不可能修一漏一；测试不再搭 workspace 账本盘；catalog 不会偷复活 ADR 已否的旧路径。
- **Before → After**：

  ```text
  Before: 两套状态机 (workspace file | store)
  After : 纯规则 → 唯一 store seam；catalog 只接受 ledger
  ```
- **Strength**：**Strong**（纯删除，过 Deletion Test）

## C1 · 跨会话待办历史三套扫描规则（Worth exploring）

- **Files**：`client/contract/attention-source.ts:168-219`（`scanPlanFromSnapshot`）· `client/ux/company-hq.tsx:536-543,867-948` · `client/tabs/AttentionTab.tsx:200-269`
- **Problem**：读一次「待办」要在三处求证是谁在扫：`attention-source` 已有候选/子代理目标/pulse 失效键的统一扫描；HQ 仍自算 `historyScan` 并只在 `sharedHistory` 不覆盖时跑它（`knownCultivationIds` 非空时必不覆盖，`company-hq.tsx:541`），`AttentionTab` 又自算 `scanTargets` / `historyKey` / 抓取 effect。三套规则已经不同（共享源对 blank base 不扫 `attention-source.ts:186`、HQ 排除 `knownCultivationIds`、AttentionTab 用 `excludedSet`）——部分是合理的 scope 差异，但**没人能一眼说清哪些是意图、哪些是漏改**；下一条排除/失效规则仍要改三处。
- **Solution**：把「给定基准会话与排除集 → 该扫哪些会话 / 何时失效 / 拉历史 / 边界」收进一个 module（直接深化 `attention-source` 的 `historyObservable` 即可）。HQ 删本地 fallback effect，AttentionTab 也订阅同一结果；`attention-history` 的低层 page reader 与 coalescer 不动。外部只认识「当前 scope 的历史快照」。
- **Benefits**：locality——归档/非公司/duty/子代理/cwd 的扫描规则一处住址；leverage——HQ、待办页签、角标同源；测试从两套合成一套。
- **Before → After**：

  ```text
  Before: attention-source.scanPlan → sharedHistory → HQ → HQ.historyScan (fallback)
          AttentionTab.scanTargets/historyKey + fetch effect → tab
  After : [base session + exclusions] → pending-history scanner → snapshot → HQ | AttentionTab | badges
  ```
- **Strength**：**Worth exploring**（AttentionTab 的基准会话与 HQ 不同，需一次小设计；不是机械三选一）

## C3 · 资源页签手动刷新状态机仍两份（Worth exploring）

- **Files**：`client/ux/company-resources.tsx:316-325,342-415,945-992,1516-1533` · `tests/client/ux/company-resources.spec.ts:1227-1385`
- **Problem**：`pickFreshSnap` 已抽出，但完整协议仍两份：`baseKey`（`JSON.stringify(baseSnap)`）、`refreshedSnap` state、address 切换清零、`handleRefresh` 的 abort、`bindTabCommandsEffect` 都在 MotionDossierTab 与 RoleProfileTab 各写一遍；`reloadResource` 的 provider 接线也复制两份。同一「手动刷新优先、base 变了就作废」策略，测试必须分别驱动两个页签才覆盖到。
- **Solution**：一个「资源页签当前 snapshot」module：输入 address、live base snapshot、reload 入口与 tab refresh 命令，由它拥有 baseKey 比较、过期响应丢弃、切地址复位；两个 tab 只取返回的 snapshot 渲染，provider 共用同一 reload 接线。
- **Benefits**：locality——刷新/失效语义住一处；leverage——两个资源页签、未来资源页签免费复用；测试只从一个 seam 验证「base 未变沿用手动快照、base 一变让位」。
- **Before → After**：

  ```text
  Before: MotionDossierTab: baseSnap → refreshedSnap → pickFreshSnap → snap
          RoleProfileTab:   baseSnap → refreshedSnap → pickFreshSnap → snap
  After : two tabs → one resource-snapshot module → snap
  ```
- **Strength**：**Worth exploring**

## H3 · 账本写后的派生链没有 owner（Worth exploring）

- **Files**：`index.ts:435-443,585-602` · `host/commands/deliverables-command.ts:307-322` · `host/ledger/catalog.ts:196-274` · `tests/host/commands/deliverables-command.spec.ts:35-50`
- **Problem**：「写 ledger → 重生成 catalog → 刷新 governance export → 报告部分失败」在 present 事件、回扫、启动、`/deliverables audit` 四处手抄，失败分支与文案各异。新写口容易忘后两步；命令测试需分别注入 audit / regenerate / exportNow 来验证顺序。
- **Solution**：一个 presented-ledger commit 操作拥有：decision（present 观测或 audit）→ store 写 → catalog 派生 → governance 导出 → 结果分类；调用方只交 decision，导出副作用作回调传入。
- **Benefits**：「索引与导出只是 ledger 投影」有唯一 owner；四路共用；测试缩成一个 store fake 加 commit 断言。
- **Before → After**：

  ```text
  Before: 4× record/audit → regenerate → exportNow
  After : 1× commit(decision) → store → index → export
  ```
- **Strength**：**Worth exploring**（可与 H2 先后做）

---

## 唯一 Top recommendation

**H1 — Host 工具守卫装配 seam**。理由：7 个调用点共享同一份 Cordis 协议与生命周期语义（最大 leverage）；DSH 合同一改要改 7 处（真实风险）；已有可复用的 `cordis-introspect` 做服务发现（不是从零造）；删除它会散回 7 个调用方（通过 Deletion Test）；相比 C2/H2 两个纯删除，它增加一处可测试的 seam，少一次复制。次选是 H2（低风险清理）与 C2（最便宜的纯删除）。

**硬停手**：本轮只报告，**没有改生产代码**，也不替你选。选定后按 02 包协议：一次只深挖 1 个候选 → 新 fresh 会话实施 → 结论落 Note 再归档。

## 已考察但不合格（没有进候选）

- `host/fs/safe-file.ts` 的单行包装族：是 R5「直连 fs」门禁的 seam，删了复杂度不会消失。
- `company-root.ts` 的 workspace 版与 `*At` 版：根语义不同，且是物理安全唯一层——不能合并。
- `workspace-fence` 的 cwd 口径：按设计用不可变 `session.header.cwd` 做锚，不能与 prd-gate/compliance 的 live cwd 合并。
- `lib/presence/attention.ts`：接口大，但各 selector 的身份规则不同，无净接口缩减。
- `company-hq.tsx` 四空间残余、`cultivation.ts` 残余：L1 已登记残余，不重复。
- `catalog-state.ts:39-91` 与 `parseCatalog` 的少量重复校验：小，且 corrupt / unsupported 分类有用。
- `CultivationBoardSections.tsx:21` 从 `CultivationInbox.tsx:38` 引 `splitSourcePathAndNote`：删了只是把三行正则复制两份，不增 locality。
- `CultivationCompose.tsx:242-341` 的 intent effect：slice 4 刚落地的内聚消费块，`intentStore` 已是真 seam，不动。
- 「`useCompanyData` 每页签各开一条 follow」：两页签汇流后仅 `live-matter-desk.tsx:471` 一个生产 caller，无重复流。

## 限制

- 两个子代理读的是 2026-11-01..2026-12-26 的 churn 热点，**不是全仓审计**；每个候选仍只是**待用户选择**的深化候选，未设计接口、未做实现验收。
- 本轮没有做 HTML 临时报告（02 包默认写 `$TMPDIR`，离线 SVG）——本仓 research 的 Markdown 载体已足够；也不碰工作树以外的持久文件。
- 未运行生产代码修改（`git status` 只应出现 `_backlog/research/deep-modules-and-layout-harvest/` 与 `_backlog/research/README.md`）。
