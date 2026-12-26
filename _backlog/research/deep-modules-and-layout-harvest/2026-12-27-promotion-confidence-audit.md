---
topic: deep-modules-and-layout-harvest
intent: 把 6 个 hotspot 候选按「可 promote 成 issue」标准重查：逐符号 consumer、合同/note 耦合、临时删除探针与兼容性
---

# Promotion 前深查：谁真的够格立 issue（2026-12-27）

> 触发：用户 2026-12-26 要求「高自信，因为调代码、挪动东西可能有潜在问题、破坏兼容、副作用」。本轮只做研究 + 可还原的本地探针；**没有 commit 生产改动，没有立 issue**。
> 基线：`d6a29713`（研究第 1 轮），探针前工作树干净，探针后用 `git checkout -- .` 还原到同一树。探针 diff 存在 `/tmp/c2-full-probe.diff`（1104 行，不入库）。
> 第一轮候选与 6 字段正文 = [hotspot 扫描页](2026-12-26-hotspot-architecture-scan.md)。本页只回答：**哪个候选现在可 promote，凭什么；哪个还不够。**

## 0 · 结论

| 候选 | 第一轮 Strength | 本轮深查后的判定 | 现在可 promote？ |
|---|---|---|---|
| **C2 五只旧页签只剩测试消费者** | Strong | **高置信**：全量删除探针在真实树上绿（typecheck / lint / 5,019 tests / `verify` 全 PASS） | **是**（建议只 promote 这一张） |
| H1 Host 工具守卫装配 seam | Strong | 事实成立；但 7 站点语义不同、无 design；先做 design-it-twice，不直接实施 | 否 |
| H2 旧 workspace 文件账本状态机 | Strong | 事实基本成立；波及 5+ 测试文件约 50 处调用、store/schema 接口与 carrier 登记，不是一次机械删除 | 否 |
| C1 跨会话待办历史三套扫描 | Worth exploring | 三套确实不同；统一需要给共享 observable 增加 scope/exclusion 参数，先设计 | 否 |
| C3 资源页签手动刷新状态机 | Worth exploring | 两处重复已确认；需要取 closure/时序的等价证明 | 否 |
| H3 账本写后派生链无 owner | Worth exploring | 四路调用确认；需 store 串行化/失败语义设计 | 否 |

**置信等级定义**（本轮自用）：`可 promote` = 事实经真实代码/测试重验、爆炸半径已枚举、在真实工作树做过预计变更并全绿、可一步 revert、无未解释的行为面。`待设计` = 事实成立但接口/语义方案未定，不能把实施交给盲写。`待核` = 第一条事实尚未完全证实。

## 1 · C2：删除旧五页签 —— 本轮唯一可 promote 的候选

### 1.1 事实重验（第一轮结论经得起复核）

- 生产侧 import `company-tabs.tsx` 的只有 `client/tabs/live-matter-desk.tsx:37`，且只取 `boardRoleLabel`。无其它 src 调用 `BoardTab` / `DagTab` / `PresenceTab` / `BudgetTab` / `TasksTab`（逐符号全仓搜；余下命中是注释）。
- `packages/company-pack/package.json` 的 `exports` 只开 `.` / `./client` / `./locale/*.json` / `./icon` / `./package.json`；`src/client/index.ts` 只导 `inject` / `apply`，**旧页签不是公开 API**。
- 唯一测试进口是 `tests/client/tabs/company-tabs-body.spec.ts`。`company-tabs.tsx` 还 re-export `PanelFrame` / `isFloatingPaneInfo` / `type PanelFrameProps` / `type PresenceMemberActionProps`；其中 `PanelFrame`、`isFloatingPaneInfo` 被 `tests/client/tabs/dag-panel.spec.ts`、`panel-frame.spec.ts`（以及 `company-panels.spec.ts` 的 `boardRoleLabel` import）用到——**这 4 个 re-export 不能顺手删**（除非同 diff 改测试 import 到 `client/contract/PanelFrame.tsx`）。
- `docs/`、`snapshots/` 搜不到旧符号/旧页签名；`tests/ui/company-tab-catalog.spec.ts` 钉的是 `company-tab-registration.ts` 的 2 个聚合页签（`公司-ops` / `company-archive`），与旧组件无关。
- 不只是「`BoardTab` 被引用」：`company-tabs.tsx` 里的内部 helper `memberTone` / `delegationSnapshotInput` / `presenceBadgeRole` 也只服务旧页签；删 tab 后一并成为死代码。
- 相牵连的「只被旧页签用」的组件：`PresencePanel` / `BudgetPanel` / `TasksPanel.tsx`（`TasksAction` / `TasksTableView`）只在旧页签 + 测试中出现。**本轮探针不动它们**（见 1.4 的范围边界）。

### 1.2 探针：在真实工作树上真的删一遍

做法（全部用可还原的工作树编辑）：把 `company-tabs.tsx` 缩到只留 `boardRoleLabel` + 4 个兼容 re-export；删 `tests/client/tabs/company-tabs-body.spec.ts`；按失败报告修机械面；跑门禁；最后 `git checkout -- .` 还原。

**第一次只删代码+spec：**

- `pnpm typecheck` → exit 0。
- `pnpm test tests/client/tabs` → 8 个文件 / **125** tests 全绿。
- `pnpm verify` → **5 个失败**，全是活文档指向被删 spec 的链接（不是产品行为）：
  - `notes/implemented/testing/2026-11-29-test-assets-wave2-client-slot-runtime.md` 2 处 `notes-link` + 1 个 `link-debt`
  - `notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md` 1 处 `bare-path`
  - 本轮研究自己的 `_backlog/research/deep-modules-and-layout-harvest/2026-12-26-hotspot-architecture-scan.md` 1 处 `bare-path`
- `pnpm test tests/repo/budget/bug-coverage.spec.ts` → 1 failed：`tests/BUG-COVERAGE.generated.md` 仍列旧 spec 的 BUG-390/582/602 覆盖行 → 需 `pnpm exec tsx tools/repo/bug-coverage.ts --write` 重生成（实跑后 4/4 通过）。
- `pnpm lint` → 3 条 R3 失败（`src` 的 unknown-cast 基线 1 条 + `tests` 的 as-never 基线 18 条「基线盈余」，外加 1 条退役 cast 指纹）。步骤：`pnpm exec tsx checks/audit/company-static-audit.ts --prune`、`… --prune-baselines`（各跑一次）→ 还报 1 条 `unknownCastExemptionMeta` 陈旧元数据 → 手删 `checks/lib/static-audit-baselines.json` 里 `packages/company-pack/src/client/tabs/company-tabs.tsx` 的 `unknownCastExemptionMeta` 键（--prune 不删元数据）。
- 机械修好后：`pnpm lint` 0 违规；`pnpm verify` **ALL PASS**（只剩既有 `dist-freshness` 警告）；`pnpm typecheck` 0；**整棵 `pnpm test`：459 文件 / 5,019 tests 全绿**。
- 探针净 diff（相对第 1 轮基线）：**8 个文件，+12 / −953 行**；`company-tabs.tsx` 338→13 行，`company-tabs-body.spec.ts` 595 行整文件删。

### 1.3 会被改动的东西（精确清单，实施必须同 diff）

| 面 | 具体 | 为什么必须 |
|---|---|---|
| 代码 | `client/tabs/company-tabs.tsx` 删 5 个 tab + 内部 helper；保留 `boardRoleLabel` 与 4 个 re-export（或不保留、同 diff 改测试 import） | 本次主体 |
| 测试 | 删 `tests/client/tabs/company-tabs-body.spec.ts`（595 行 / 全部是旧页签）；**不要**碰 `company-panels.spec.ts` 里还活着的 BoardPanel/DagPanel 用例 | 只删对被删对象负责的 spec |
| 生成物 | `tests/BUG-COVERAGE.generated.md` 用 `pnpm exec tsx tools/repo/bug-coverage.ts --write` 重生成 | 否则 bug-coverage.spec 红 |
| 基线 | `checks/lib/static-audit-baselines.json`（prune-baselines 后手删 `unknownCastExemptionMeta` 一条）；`checks/lib/no-unknown-casts-baseline.json`（1 条 hash 基线被 --prune 删） | lint R3 |
| 活 note 链 | `notes/implemented/testing/2026-11-29-test-assets-wave2-client-slot-runtime.md`（2 处链接）、`notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md`（1 处反引号）改成「已随旧五页签删除」或去掉链接 | 否则 verify 5 红 / link-debt |
| 本轮研究 | 上面 hot 扫描页里的旧 spec 路径引用需同 diff 改成「已删」 | 否则 bare-path 红 |
| 不需改 | `docs/`（0 命中）、`snapshots/`（0 命中）、`company-tab-registration.ts`（参注册只有 2 个聚合页签）、`company-tab-catalog.spec`、`package.json exports` | 已核实 |

### 1.4 范围边界与不做的部分

- **不做** `PresencePanel` / `BudgetPanel` / `TasksPanel`（含 `TasksAction`/`TasksTableView`）的删除。它们本轮仍是测试消费；删它们要切 `tests/client/tabs/company-panels.spec.ts` 的多个 describe 块（~ 三分之二），需另一张卡、独立验证。先用最小心跳立 C2。
- **不动** `tabs.board.label` 等 locale 键（删了会动字典 parity 测试；先留）。
- **不**改公开导出；**不**改 tab 注册面。
- **证据边界**：本轮跑的是 typecheck、lint、verify、全量 `pnpm test`。没跑浏览器 smoke（改的一片代码不被生产 import；如实施需要可补一次 `client-load`/`ui-scene` 但没有行为面的因果链）。

### 1.5 兼容与回滚

- 无公开 API 变化（exports 包面只有两个入口）；无运行期 import（全量测试证明）。
- 一步 revert：整个删除是一个 commit，`git revert` 即回到删除前。探针后我用 `git checkout -- .` 复原，当前树 = `d6a29713` 干净。
- 唯一「非纯删除」的动作是修活 note 里的死链（3 处）与基线/prune 的数值收紧——都是机械、可复查的。

**所以 C2 的高置信不是「子代理说 Strong」，而是：逐符号核过调用方 → 最小删除 → 失败列表 = 全量机械面 → 全修后 4 种门禁 + 5,019 个测试真的绿 → 还原。**

## 2 · H2 旧 workspace 文件账本：事实成立，但还不够

- 第一轮的「生产只剩未触达的回退」经重验成立，但理由要说全：`index.ts` 的 `ensureSecondaryWorkspaceCatalog(..., cwd, workspace)` 无 ledger 的调用（line 359）在 `ledgerForWorkspace === undefined` 分支；`ledgerForWorkspace` 只在 `runtime.dataBlocked` 时 undefined，而同一函数开头 `if (runtime.dataBlocked || …) return` → 该 else 支不可达。`regenerateCatalog` 的 `presented` 默认分支（`catalog.ts:210`）现在只有测试走。
- **但删除不是「删 5 个函数」**：
  - `setPresentedAudit` 21 次（`tests/host/ledger/catalog.spec.ts`）、`readPresentedLedger` 20 次 / 4 个文件、`recordPresented` 2、`writePresentedLedger` 2 / `tests/host/contract/company-root-safety.spec.ts`、`presentedFinalDrift` 4（`presented-domain.spec.ts`）… 合计 5 个测试文件 ~50 处要改或删。
  - `checks/lib/carrier-registry.ts:98-105` 的 `presented.write` 注册、`company-root-safety.spec.ts` 写者案例依赖 `writePresentedLedger`。
  - `catalog.ts:41-44` 的整族 re-export 与 `regenerateCatalog(companyHome, presented?)` 的**可选参数契约**要变成必填（至少 20 处测试调用传 ledger）——这是 API 契约变更，不是删 code。
  - `presentedFromLegacyCatalog` / `ensurePresentedLedger` 和 `presented-ledger-legacy.ts` 的兼容适配器仍有 `preserveLegacySlugsOnUpgrade` / `legacyArchivePresentedOf` 等被现行 `mergePresented` / `presentedOf` 在用——不能整包删。
- **结论**：H2 需要先做一次「cut 在哪」的设计（特别 `regenerateCatalog` 的默认参数与兼容）、并在真实树上同样跑探针；本轮不 promote。下一步建议：单独给 H2 做 1 个 design 轮（或先只删明确未被 src 引用的 5 个纯死函数，留 `readPresentedLedger` fallback 作为另一层）。

## 3 · H1 Host 工具守卫装配 seam：事实成立，方案未定

- 7 个注册点已逐个核对（prd-gate、duty-tool-guard、workspace-fence、compliance-guards、team-seat-guard、tool-diet、duty-agent）；`tools.guard` 与 `pre-execute` 的 fallback 语义确实各自手写；4 种同形 exec 窄型存在。
- **不能直接 promote 的理由**：七处的生命周期/挂载语义不同——`injectEachAgent(scope, agent)` 的 per-agent scope vs host ctx；`workspace-fence` 的异步 `schedule` 归属检查需要 `pre-execute` + `prepend`；`tool-diet` 还要 `tools.restrict`；有的用 `ctx.effect` 管理 disposer，有的没有；`duty-agent` 走 agentCtx 的 per-agent 挂载。新 helper 必须**同时**回答「哪些语义统一、哪些刻意保留」，并证明 HMR、单测替身、fail-open/fail-closed 顺序不变。需要一轮 design-it-twice 或至少 2–3 个接口草图对比。
- **本轮未做**：不写代码、不确定接口。它是「Strong 但待设计」，不是「可直接立实施 issue」。

## 4 · C1 / C3 / H3：本轮只重验了「事实成立」

- **C1**：`attention-source.ts` 的共享 `historyObservable` 经 `scanPlanFromSnapshot` 已经带了 `archivedIds` + 非公司排除 + cwd 失效键；HQ 的 `historyScan` 另带 `knownCultivationIds` + `expandedArchivedSet`，`AttentionTab` 的 `excludedSet` 更窄。共享历史的 `isSharedHistoryCovering` 条件是「cwd 等 + knownCultivationIds.size === 0」→ 不是「三处同 bug」而是「两个真实的 per-scope 差异 + 一处应当复用」。统一需要给共享 source 传 scope/excluded 集、处理 cwd 判定，改动面在 3 个 hot file + 一个大 spec；**先设计**。
- **C3**：`company-resources.tsx` 343-417 vs 958-993 两段 `baseKey → refreshedSnap → handleRefresh → bindTabCommandsEffect → pickFreshSnap` 逐行同构（已核）。合并是抽出纯 snapshot 状态机 hook；**需证明** state 更新时机/abort/闭包与 React 刷新兼容，不可直接抄。未做成探针。
- **H3**：四路（`index.ts` 的 present/rescan、`deliverables-command` 的 audit、`catalog.ts` 的 secondary）确有「ledger 写→catalog→export→分类」重复；合并要定义 store 串行化与部分失败语义（`serializeStore` 已住 `presented-domain`）。先设计。
- 三个都没有像 C2 那样做「完整删除探针」，**所以不 promote**。

## 5 · 下一步

1. 用户点头后，**只为 C2 立 issue**（可把 1.2–1.4 的精确清单与验收搬进去；验收每条写可执行命令 + 红形态）。
2. H1：若要推，先开 design-it-twice（3 套互斥约束成功标准 = 7 处全部换装后 typecheck/lint/全量 test 绿，且门禁/失败语义不变）。
3. H2：先做 cut 设计与探针；C1/C3/H3 作为后续 Worth exploring，不抢跑。
4. 本轮树保持 `d6a29713` 干净；探针 diff 只在 `/tmp/c2-full-probe.diff`（不入库，想复现可照 1.2 重跑）。

5. **2026-12-27**：用户 promote 指令 → C2 已升格为 [2026-12-27-delete-legacy-five-tabs.md](../../issues/2026-12-27-delete-legacy-five-tabs.md)（`status: 待落地`，`去向: implementation`）。其余候选仍未 promote。
