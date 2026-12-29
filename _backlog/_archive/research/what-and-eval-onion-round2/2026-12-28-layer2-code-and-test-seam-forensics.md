---
topic: 二轮代码架构、历史缺陷与测试面深审（HEAD 9b4a674a）：为什么 7 轮防漏后 6 大缺陷工厂仍敞开
intent: 用 HEAD 9b4a674a 的精确统计、L0 全量 60 卡根因分桶与源码行号，定位 W1/W2 未触及的生成性缺陷工厂与阻挡 Replace-Don't-Layer 的 4 道机械棘轮
---

# 二轮代码架构、历史缺陷与测试面深审（HEAD `9b4a674a`）

> 取证基线：2026-12-28 HEAD `9b4a674a`（已含 W0A `dc31cba0`、W0B `835fdecf`、W1A `f5cf3c36`、W1B `fc5998ca`、W1C `4a61ee4d`、W2 `9b4a674a`）。

## 一、1,257 槽位精确守恒与遥测失忆

交叉核对 `_backlog/_archive/ledger.json`、`_backlog/_archive/escape-stats.json`、`_backlog/_archive/fixed_bugs/` 与 `_backlog/_archive/suspended_bugs/`：

| 桶位 | 数量 | 一手出处 |
|---|---:|---|
| **真已修缺陷（`已修`）** | **1,204** | L1 `escape-stats.json`（1,146，至 `BUG-1197`）+ L0 `fixed_bugs/`（58 `已修`） |
| **已结非缺陷 / 撤回（`已结`）** | **13** | L1 `ledger.json` 7 epoch（11）+ L0 `fixed_bugs/`（`BUG-1241`、`BUG-1247`） |
| **挂起待修（`待修`）** | **2** | `_backlog/_archive/suspended_bugs/`（`BUG-212`、`BUG-754`） |
| **跳号 / 未分配** | **38** | `BUG-717..753`（37）+ `BUG-875`（1） |
| **总槽位（`Next BUG ID = 1258`）** | **1,257** | 精确守恒：`1,204 + 13 + 2 + 38 = 1,257` |

- **30 天逃逸审计**（`2026-11-29..2026-12-28`）：`790` 已修 / `984` 非 merge 提交 = **`80.28 bugs / 100 commits`**（确定性 `735 = 93.0%`，概率性 `55 = 7.0%`）；`169` 个复发热点、`160` 个多波次结构债模块。
- **单日爆发峰值**：`2026-11-13`（63）、`2026-12-04`（91）、`2026-12-21`（93）、**`2026-12-23`（134）**、**`2026-12-27`（74 = R2 28 + R3 46）**。
- **历史全量失败类**（L1 `N=1,146`）：Class 9（Client UI/布局）**355（31.0%）**，Class 1（纯逻辑/解析）**192（16.8%）**，Class 8（子进程/沙箱/并发）**152（13.3%）**，Class 12（文档/指针）**106（9.2%）**，Class 13（Agent 行为/评测）**91（7.9%）**，Class 6（会话/持久化）**84（7.3%）**。
- **新发现的遥测失忆缺陷（`tools/lib/repo/escape-ledger.ts:190-272, 443-506`）**：
  1. `extractPriorBugRefs()` 仅扫描 L0 磁盘上的 `.md` 文件，`escape-stats.json` 不持久化 `priorBugRefs` / `fixBiteCount`——导致每次 `pnpm backlog:gc` 都将已剪枝宿主热点（`cultivation.ts`、`workspace-fence-rules.ts`、`compliance-guards.ts`、`src/index.ts`、`presented-ledger.ts`）的 `FixBites` **抹零为 0**，掩盖真实重咬灾情。
  2. `escape-ledger.ts` 将确定性宿主校验/委派代码（`prd-gate`、`req-check`、`delegation`）错误计入 Class 13，虚高概率性缺陷占比。

## 二、L0 全量 60 卡（`BUG-1198..1257`）无重叠根因解剖

| 根因桶 | 数量 | 占比 | 代表卡与一线实证 |
|---|---:|---:|---|
| **(a) 缺领域概念 / 状态机 / 有界截断 / 加载态不变量** | **16** | **26.7%** | 静默截断 5（`1204/1217/1218/1248/1249`）；`unreadable≠empty`/首读态 4（`1212/1213/1235/1236`）；域分类/哨兵/计数 7（`1206/1208/1209/1231/1240/1244/1256`） |
| **(b) 双源 / 分散事实源与 vendor UI 重实现漂移** | **10** | **16.7%** | 跨端分叉 6（`1200/1215/1227/1230/1246/1251`）；重写 vendor `QuestionComposer`/`seat-store`/tabs 4（`1201/1210/1216/1252`） |
| **(d) 局部补丁引发的同日 FixBite / 漏修兄弟点** | **9** | **15.0%** | 直接回归 4（`1219/1225/1234/1242`）；漏兄弟点 5（`1214/1220/1223/1237/1245`） |
| **(f) 自由正则 / 非类型化错误码复用 / i18n 漏失** | **9** | **15.0%** | 手写正则/脱敏 5（`1203/1205/1221/1222/1224`）；错误码复用与双语/双花括号 4（`1226/1232/1233/1250`） |
| **(e) React Effect / ABA / 焦点 / HMR 生命周期** | **8** | **13.3%** | `1198/1199/1211/1238/1239/1243/1254/1257` |
| **(c) 缺事前失败路径 User Story / 边界契约** | **6** | **10.0%** | `1202/1207/1228/1229/1253/1255` |
| **已结非缺陷 / 撤回** | **2** | **3.3%** | `1241`（反证）、`1247`（死面板 `TasksPanel.tsx` 无调用方，W1C 已删） |

### 典型“头痛医头”FixBite 链（全部发生在数小时内）

1. **`BUG-1204 → BUG-1220 → BUG-1223`**（`company-resources.tsx`）：先补 `finalFull` 只接到 `extractDraftCitations`，12 行下方 `extractPendingSources` 仍读 240 行预览（`1220`）；随后 `readFinalFull` 两个 `eof` 分支都返回 `text`（`1223`），再次静默截断 >2,000 行终稿。
2. **`BUG-1192 → BUG-1211 → BUG-1234`**（`StrategyPanel.tsx`）：加 `inFlightRef` + 单槽 `pendingCommitRef` + `activeSessionRef === targetSession` → A→B→A 切回解锁正在保存的请求（`1211`），单槽丢弃前一次点击（`1234`），盲审又发现失败后排队项仍继续发射（`689ce295`）。
3. **`BUG-1206 → BUG-1225` 与 `BUG-1207 → BUG-1219`**（`company-resources.tsx`）：把 `/全员/` 改成精确匹配 `全员五人`/`全员六人` 立刻炸掉 `全员+交叉核对`（`1225`）；把反转改为 `localeCompare` 立刻把 `"date-pending"` 排到 `"2026-..."` 前面（`1219`）。
4. **`BUG-1194 → BUG-1214`**（`company-hq.tsx`）：修默认目标时留 `selfSessionId ?? primaryId` 静默回退 CEO，而非强约束 `TargetSeat`。
5. **`BUG-1185 → BUG-1244 / 1245 / 1246`**（`live-matter-desk.tsx`、`DelegationFlowPanel.tsx`）：局部修补 `unavailable → done`，没建单源席位状态格，结果 `unknown` 被折成 `continuable`、`running` 覆盖 `failed`、流程图终态失败显示空闲点。

**为什么 456+ spec 与 58 门全部放过这 58 张真缺陷？** ① 夹具只给快乐路径（4 行字符串、预排序日期、只写 `全员六人`、总填 `agentPreset`）；② 91.3% 的 `BUG-nnn` 具名守卫保护的是“旧疤痕”，不锁住跨消费者不变量；③ 50% 门禁在管簿记，且正则门禁自身有洞（如 `locales.spec.ts` 匹配到 `{{limit}}` 内层的 `{limit}`）；④ 存在作者自证偏差——Round 3 全部 6 批修完作者自测均绿，仍被独立盲审拦出 blocker。

## 三、历次 7 轮防漏后，HEAD `9b4a674a` 仍完全敞开的 6 大缺陷工厂

已真正根治的资产先记清楚：`styles.ts` 已拆为 28 份 CSS Modules（0 复发）、4 只死面板已删、`hostDirectFsAllowlist`/`clientRawSlotRegister`/`frozenHeaderRead`/`silentCatch` 压至 `3/0/0/0`。但历次 7 轮防漏（`post-ux-bug-leakage-anatomy`、`quality-gate-decay-and-bypass-economics`、`stop-recurring-bugs-and-pstack-04`、`shape-data-and-evals-pstack-05`、`user-story-e2e-round2/3` 及一轮 W1/W2）主要加了**事后检测**或拆了**叶子只读 helper**，以下 **6 大缺陷工厂在 HEAD `9b4a674a` 依然敞开**：

### 工厂 1：无共享 `src/lib/` 编解码器的斜杠命令字符串 RPC + 自由格式 Markdown 数据库

- **Client → Host 写路径零类型化契约**：
  - `/cultivation`：`packages/company-pack/src/client/contract/cultivation-actions.ts` 拼字符串与 `::` ↔ `cultivation-command-parse.ts` / `cultivation.ts` 手拆；`500` / `16_000` 长度上限在客户端与宿主共硬编码 **4 处**（`cultivation.ts:782/785, 868/872, 1605/1607` 与 `cultivation-actions.ts:138,157`）。
  - `/company-settings` **现存活缺陷**：`packages/company-pack/src/client/startup/startup-handlers.ts:72` 对 `'auto'` 外包引号 `'"auto"'`，而 `packages/company-pack/src/host/commands/settings-command.ts:75` 无条件剥除首尾引号——**有损往返**，会损坏任意本身带引号的字面值。
  - `/deliverables request-signoff` 与 `/req|prd|delivery check` 直接在 React 事件处理器中拼斜杠命令字符串（`company-hq.tsx:662,669`、`company-resources.tsx:1305`）；`/company-diagnostics client-error` 在命令行里塞 `encodeURIComponent(JSON.stringify(entry))`（`client/index.ts:220`）。
  - 全部命令仅返回 `{ kind: 'success' | 'error'; text?: string }` 散文，无结构化错误码——导致测试与 UI 被迫断言中文子串。
- **Host ↔ Client 读模型 / Hub Schema 分裂**：`zod` 仅在 5 个宿主文件使用；`companySessionPulse` 在 `packages/company-pack/src/host/delegation/company-session-pulse.ts:179-189`（严格必填 Zod）与 `packages/company-pack/src/lib/company/session-pulse.ts`（手写全可选解析且无直测）各存一份；`packages/company-pack/src/lib/company/collaboration-inbox.ts`（1,102L / 47 导出）、`packages/company-pack/src/host/hub/hub-server.ts`（637L）与 `hub-store.ts`（884L）均手写 `typeof` 解析 JSON。
- **Markdown 重复解析**：`packages/company-pack/src/lib/docs/prd-check.ts`（624L）与 `packages/company-pack/src/lib/docs/requirements-check.ts`（803L）仍各自解析 YAML 头、列表、`json` 围栏、标题块与 AC 归属（历史已产生 `BUG-901`、`BUG-939` 漂移），且都只输出中文散文报错。

### 工厂 2：`company-hq.tsx` 的 3 处现存活 ABA 写竞态与 58-hook 上帝组件

`packages/company-pack/src/client/ux/company-hq.tsx`（1,073L，82 历史缺陷，10 `useState` / 8 `useEffect` / 8 `useRef` / 15 `useCallback` / 17 `useMemo` = **58 hooks**）：

- W1B 仅给**读路径**接上 `useScopedAsyncLoad`，**写路径仍保留 3 处活的 `BUG-1211` 类 ABA 漏洞**：`handleRevokeRule`（`L504-518`）、`handleVerifyRule`（`L531-548`）及 bucket action（`L652-665`）全部使用 `activeScopeRef.current !== capturedScope` 字符串相等，而非单调递增的代际 epoch token。
- `L310-312` 在 render 期直接 mutate `pinnedSessionIdRef.current`；`CompanyHqInjected` 有 **33 个注入字段**，子组件透传 19–22 个 props 并夹带 `isRulesBusyRef` / `isBucketBusyRef` 闭包。

### 工厂 3：W1B 之后仍并存 3 套独立待办历史扫描引擎

`packages/company-pack/src/client/index.ts:409` 未把 `switchableHistory` 传入 `registerCompanyTabsWiring`，导致 `packages/company-pack/src/client/tabs/AttentionTab.tsx`（424L）仍维持自己的 `15s setInterval` + `2s setInterval` + `follow()` 流循环 + `excludedSet` + 10 字段 `AttentionBoundaries`；同时 `company-hq.tsx:533-574` 仍留有回退扫描器与脆弱的 `hasUncoveredWorkshopSession` 补丁。

### 工厂 4：未拆解上帝文件与多处活臭味（`packages/company-pack/src/` 275 文件 / 71,214 行）

| 热点文件 | 当前体量（HEAD `9b4a674a`） | 核心结构债与活缺陷 |
|---|---|---|
| `packages/company-pack/src/client/locales.ts` | **1,744L** / 839 键双语平铺（111 提交，45 spec 直引） | 0 编译期 `{param}` 类型检查（`BUG-1250` 类）；9 组手拆 `*One` 单复数；**33 个残留死键**（29 完全无人用 + 4 仅测试用）；另有 **696L 影子字典**（cultivation-copy；2026-12-29 已并回 locales / cultivation-language） |
| `packages/company-pack/src/client/ux/company-resources.tsx` | **1,687L**（W1 后反涨！）/ 38 导出 / 27 hooks / 96 正则 | 混装 5 层；`L365` 的 `useRefreshableResource` 对含 `finalFull` 的整对象做 `JSON.stringify(baseSnap)`；`L490-550` 两组手写 `AbortController` + `draftCacheRef`；`L1546` 硬编码日期 `'2026-11-05'`；7 处 `String.fromCharCode` 规避 R2 lint |
| `packages/company-pack/src/host/cultivation/cultivation.ts` | **1,676L** / 42 函数 / 134 正则（**19 波复发 #1**，W1 零改） | 混装作用域解析（重复 3 处）、12 子命令手写 CLI 解析、无错误码散文结果、两阶段 CAS/journal/Hub 副作用及重复校验 |
| `packages/company-pack/src/client/index.ts` | **1,061L**（W1 零改，60 本地 import） | 混入 `registerTitle`（直扫 DOM + `MutationObserver`）、`registerSidebarIdentity`（手写异步双文件 loader，重复 `useScopedAsyncLoad`）、`openMemberAside` `Reflect.get` 探测 |
| `packages/company-pack/src/host/delegation/compliance-guards.ts` | **904L** / 114 正则 | 48 条 Markdown/org 编制正则与守卫判定纠缠；W1C 仅抽出 19 行 `attachAgentToolGuard` |
| `packages/company-pack/src/host/fs/workspace-fence-rules.ts` | **528L** / 74 正则（W1 零改） | **活缺陷（`L392-394`）**：`HOST_OWNED_WRITE_DIRS` 含 4 个目录，拒绝文案却硬编码 `.dsh-company/overrides/`（误导 `cultivation/records` 与 `signoffs`）；手抄 `extractApplyPatchPaths` 而非复用 vendor `parsePatch`；7 张分散策略表 |
| `packages/company-pack/src/lib/presence/attention.ts` | **755L** / 30 导出 / 83 正则 | `PendingApprovals` 与 `pendingAsks()` 仍用旧 `{ items, capped }` 未迁 `Bounded<T>`；4 层启发式去重因入口缺少规范身份信封；`ZH_COLON_CHAR` 规避 R2 |
| `packages/company-pack/src/index.ts` | **631L**（`apply()` 独占 375L） | 单函数串联 15 个宿主子系统与硬编码上限 `500` 的 `outboundConsults` Map |

### 工厂 5：新兴 Client 端重实现 vendor DSH 原语（12-27 单日 13 缺陷）

`packages/company-pack/src/client/ux/board-decision-card.tsx`（844L，16 hooks）、`packages/company-pack/src/client/startup/StrategyPanel.tsx`（430L，19 hooks）与 `packages/company-pack/src/client/preset-picker/picker-store.ts`（446L）绕开上游 `QuestionComposer` / `seat-store` 语义自建平行实现，直接引发 `BUG-1192/1201/1202/1208/1209/1210/1211/1234..1239` 连续漂移。

### 工厂 6：现行合同文档与磁盘脱节

- [`docs/contracts/host-and-lib.md`](../../../../docs/contracts/host-and-lib.md)：仍称 `src/lib/` 仅 9 个域（漏 `prompt/`）；§2 漏列 `host/hub/`（1,521L）、`host/company-node/`（~4,800L）与 `host/shared/`；对 Hub 协议、命令线编解码与 `workspace-fence-rules.ts` host-owned 写保护零契约。
- [`docs/contracts/client-ui.md`](../../../../docs/contracts/client-ui.md)：声称 `zh`/`en` 仅住 `locales.ts` + `roles.ts`，漏记 696L `cultivation-copy.ts`、3 套待办轮询引擎及浏览器全局副作用通道（`CULTIVATION_CHANGED_EVENT`、`localStorage`、`MutationObserver`、`window.__DSH_COMPANY_ERRORS__`）。
- [`packages/company-pack/src/README.md`](../../../../packages/company-pack/src/README.md)：漏列 8 个核心 `client/contract/` 模块，且“纯 view model 不写中文”声明与 `String.fromCharCode` 绕过及 `cultivation-copy.ts` 矛盾。

## 四、测试面为什么仍被“叠层补丁”锁死（W2 之后）

- **体量与扇出**：**488** 份 spec/test 共 **148,625 行**（含 support 共 **151,936 行**，为 `src/` 的 **2.1×**）。`tests/ -> src/` 直接 import 高达 **253 / 274（92.3%）** 个可执行源码模块 + 18/29 份 `.css`。322/488 份文件含 `BUG-nnn` 标记（1,828 个文件×BUG 条目）。
- **合并未去耦**：W2 把 `company-hq-round3.spec.tsx` 并入 `tests/client/ux/company-hq.spec.ts`，造成 **7,094 行巨无霸**（77 `it` / 57 BUG / **862 `vi.fn/spyOn`** / **259 `[data-*]` 查询** / 53 段 `// 负例留证` / 29 条 `src/` import）。仍残留 **16+ 份** `*-edge-paths` / `*-edges` / `*-round*` / `*-regressions` 补丁文件（含 register-s3-ux-edge-paths、workspace-fence-guard-edges 等；两者的补丁文件后均已并回 `tests/client/ux/company-hq.spec.ts` / `tests/host/fs/workspace-fence.spec.ts`）。
- **真实底座使用率低**：`tests/client/`（97 份）仅 **14** 份走 `SlotTestRuntime`（37 份手搭 `createRoot` + mock 壳）；`tests/host/`（124 份）仅 **65** 份走真 Cordis `Context`（48% 手搭假 `ctx`）。**0 份**使用 `fast-check`，而仓库内已有高杠杆正面标杆——`tests/client/contract/attention-parity.property.spec.ts`（323 行以 180–200 次随机差分守住 9 张 BUG）。

### 4 道从物理上惩罚 `Replace, don't layer` 的机械棘轮

1. **`tests/repo/budget/bug-coverage.spec.ts` + `tests/support/bug-coverage-baseline.json`**：强制每张 `opened ≥ 2026-11-15` 的已修 BUG 在测试标题中保留字面 `BUG-nnn` 且覆盖数只升不降——用 1 条深层不变量/属性测试替代 20 条脆微测会直接判红。
2. **`checks/gates/guard-red-record.ts`**：要求标题里每个 `BUG-nnn` 在**同一文件**带 `// 负例留证 YYYY-MM-DD：…BUG-nnn…`——搬迁或用架构根除缺陷时被迫机械搬运 50+ 条陈旧注释。
3. **`checks/lib/coverage-baseline.json`（395 条单文件下限：286 份 stmt ≥95%，255 份 branch ≥90%）**：任何拆分上帝文件或删除内部防御分支的动作都触发 `new-below-floor` / `regressed` / `missing-baseline`，直接倒逼 `workspace-fence-guard-edges.spec.ts` 一类 monkey-patch 补覆盖文件。
4. **`tests/repo/structure/mirror.spec.ts`**：强制 `tests/{host,client,lib}/*` 与 `src/` 目录名 1:1 对应，挤压跨层旅程测试与公开 Seam 契约测试空间。
