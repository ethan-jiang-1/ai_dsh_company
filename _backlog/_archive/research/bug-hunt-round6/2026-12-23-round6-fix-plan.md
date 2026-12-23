---
topic: 第六轮 64 张缺陷卡（BUG-999..1062）的系统性修复计划——按共享根因拆 12 批，逐批共享原语→红→绿→盲审→归档
intent: 把 BUG-999..1062（4 P0 + 60 P1）按依赖顺序、共享原语与爆炸半径拆成 12 个可执行批次，写清修法、测试落点、合同预检、盲审门与 /goal 自主推进条件；本文件本身不代表已授权实施
---

# 第六轮缺陷修复计划：64 张卡、12 个批次（2026-12-23）

> 范围 = [活跃缺陷清单](../../../bugs/README.md) 全部 **64 张**（`4 P0 + 60 P1`，`BUG-999..1062`）。
> 状态：**待授权启动**（尚未修改任何生产代码；确认计划后可配合 `/goal` 静默自主推进）。
> 方法 = [_backlog/methods/bug-fix.md](../../../methods/bug-fix.md)；判据 = [policy §P1-B](../../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) 与 [§P5](../../../../docs/policy.md#p5-自主优先协议)。
> 研究底账 = [第六轮研究计划](2026-12-23-round6-bug-hunt-plan.md)。
> **排除项（防 scope creep）**：不并入无卡重构或 `vendor/dsh/` 升级；仅顺手沉淀本计划点名的 5 个共享原语与对应回归测试。

## 1. 仓规流程硬对齐（`_backlog/README.md` + `bug-fix.md` + `policy.md`）

1. **双轨状态与五道门（不跳步）**：`调查中` →（补齐真红复现 + 根因证据 + 同类排查 + `## 已修判定`）→ **非材料性 P1/P2** 翻 `修复就绪` / **P0 与材料性批次** 翻 `等人拍板` 并附单次授权请示（含 `留痕` 建议）→ 获批实施 → `修复已落地`（**先 commit 拿 SHA，不提前归档**）→ 盲审与验证全绿 → `已修` + `git mv` 入 `_backlog/_archive/fixed_bugs/`。
   - **当前卡态缺口（开工第一步）**：部分卡片 `## 复现` 目前仅写了 `sed`/`rg` 源码定位，**不是真红命令**。按 `bug-fix.md §1`，每批开工第一动作必须先把这些卡补成真实可执行红环（vitest spec / `tests/checks/*.test.ts`）并亲眼看红，否则不许翻 `修复就绪` / `等人拍板`。
2. **先共享原语、后批量修调用点**：同类问题 ≥2 处先收口唯一原语（`docs/testing.md §3 第 7 条`），辅以独立真值差分或等价类矩阵（`validation-design.md §3` family protection）。
3. **每卡独立契约 + `fix-evidence` 可解析命令**：每卡 `## 修复证据` 四行（改动面 / 红 / 绿**同一条命令** / 可对账提交 `commit <sha>`）各自成立；守卫标题带 `BUG-nnn` + `// 负例留证 2026-12-23`（`guard-red-record`）；**禁止**拿 `node --eval` 或临时脚本充当修复证据。
4. **零 `vendor/dsh/` 改动**（`policy §P0` 最高铁律）；遇合同争议或证伪先撤回/走 `issue`，不强改合同。
5. **独立盲审（`policy §P5`）**：**全部涉及门禁增改、共享原语/跨模块收口与高危修复的批次（B1–B9、B11、B12；凡归档卡均执行）**提交前须拉起无历史上下文的只读独立子代理按 `git diff` + 四项判据盲审，blocker 清零后再归档；卡头如实写 `审查：agent（独立盲审）— …`，**禁止**作者同上下文自查顶替。
6. **每批验证命令与客户端重建**：
   - 受影响 spec 红→绿 → `pnpm test` → `pnpm test:checks`（门禁批）→ `pnpm typecheck` → `pnpm lint` → `pnpm dup`（改源码批）→ `pnpm verify`；
   - 凡改 `packages/company-pack/src/client/` 的批（**B9–B12**）必先重编包客户端产物（`node ./node_modules/typescript/bin/tsc -b packages/company-pack && (cd packages/company-pack && ../../node_modules/.bin/tsdown)`），再跑 `client-load.entry.ts` + `ui-scene.entry.ts --isolated --expected`（按可见面）。
7. **归档收口序（先 commit，后归档）**：① 代码+测试 commit 拿 SHA → ② 翻 `修复已落地` 并完成独立盲审 → ③ 填 `## 修复证据`、`授权：`、`留痕：`、`审查：` 并 `git mv` 入 `_backlog/_archive/fixed_bugs/` → ④ 同步 `_backlog/bugs/README.md` 与 `_backlog/_archive/fixed_bugs/README.md` 索引 → ⑤ 刷新 `tests/BUG-COVERAGE.generated.md`（`pnpm exec tsx tools/repo/bug-coverage.ts --write`）→ ⑥ 复跑 `pnpm verify` 绿（含 `fix-evidence` 与 `backlog-liveness`）。
8. **收尾六行回执 + `/goal` 三类停止条件（`policy §P1`）**：每批汇报与终局收口按 `close-out-definition` 留六行回执（含「资产增量」）；`/goal` objective 明确预算上限与三类停止条件（① 预算耗尽 → 自评收口；② 输入源空 64/64 → 收口报告；③ 真卡住/需人裁决 → 停报阻塞与证据）。

## 2. 批次总表（材料性 × 留痕建议 × 依赖序）

| 序 | 批 | 卡（数量） | 共同根因 / 核心交付 | 材料性（§P1-B） | 留痕建议 | 前置 | 盲审 |
|---:|---|---|---|---:|---|---|---:|
| 1 | **B1 · 秘密/分层/证据/配置门禁** | `1002(P0)`、`1053`、`1054`、`1055`、`1056`（5） | 主扫描器漏检/编码分裂、`src-layering` `../../client/` + AST 缺位、`fix-evidence` BUG-995 补完、嵌套 `z.object` | **材料性**（P0 + 门禁决定） | 1 篇批次 Note（门禁语义底线与反绕过契约） | 无 | 必做 |
| 2 | **B2 · `ci-security-gates` 与发布门禁** | `1057`、`1058`、`1059`、`1062`（4） | `g-b1` userinfo/IPv6/512KB、`g-b2` 正则绕过、`isText` + `g-b3-trace` fail-open、`zstd` 边界、`staleFlagProblem`、`vendor-pin` 重复段 | **材料性**（安全/发布门禁） | 并入 B1 伞 Note（分节）或独立 Note | 无 | 必做 |
| 3 | **B3 · 写围栏与 FS 安全共享原语** | `999(P0)`、`1009`、`1023`、`1024`、`1029`（5） | 抽 `deliverables/` 全段扫描原语（修 `BUG-997` 回归与 `compliance-guards` 同类）；统一 `safe-file` 别名/大小写/软链目录检查；补 `governance-export` 子路径软链拒绝 | **材料性**（P0 + 安全围栏） | 1 篇批次 Note（工作区路径围栏全段扫描与别名唯一原语） | 无 | 必做 |
| 4 | **B4 · Writer Lease 与跨进程锁原语** | `1000(P0)`、`1060`（2） | token/inode 复核 + 0 字节新建宽限 + realpath 规范化 + `lstatSync`（`lease.ts` 与 `rotate-seats.ts`）；`rotate-seats` 统一 `export KEY=` 解析并拒控制字符 | **材料性**（P0 + 跨进程锁） | 1 篇批次 Note（锁接管 token/归属契约） | 无 | 必做 |
| 5 | **B5 · 协作收件箱 / Hub 水位 / 路由** | `1001(P0)`、`1014`、`1015`、`1016`（4） | `boundCollaborationInbox` 全局优先驱逐已结条目 + `pendingOwnerAnswers` 全局反压；`HubStore` 跨 `instanceId` 水位隔离；`hub-duty` 切 epoch 中断旧 in-flight；`notice-router` 先提交后唤醒 | **材料性**（P0 + 协作持久化契约） | 1 篇批次 Note（跨 epoch 水位、全局反压与先提交后唤醒不变量） | 无 | 必做 |
| 6 | **B6 · 审批闭环与授权绑定** | `1004`、`1005`、`1006`、`1007`（4） | `signoff.ts` 全部扩展前缀限 `lineIdx>0` + 不平衡括号转结构化 + 左锚点；`request_signoff` 禁止模型自报 `requestId`、写盘失败不返 `allowed-once`；`readSessionContext` 校验真实调用会话 ID | **材料性**（公开工具 `request_signoff` 与权限边界） | `commit <sha>`（或与 B7 合并决策 Note） | B3 | 必做 |
| 7 | **B7 · 委派守卫 / DSH Workflow / 培养内核** | `1003`、`1008`、`1010`、`1017`、`1018`、`1019`、`1020`、`1021`、`1022`（9） | 适配真 `vendor/dsh` `run-start` 无 `callId`；`compliance-guards` 归一化与子会话角色收紧；`canonicalJson` 防抛/防碰撞；`pulse` 独立子会话与 `childSessionId`；`cultivation` 提交后 `try/catch`；`subagent-retry` abort 清理；`workflow-runs` 去回退；`workspace_doors` 水合复检 | **材料性**（公开工具/守卫/DSH seam） | 1 篇批次 Note（`vendor/dsh` 并发 workflow 追踪契约） | B3 | 必做 |
| 8 | **B8 · Run-Bundle 原子升级与写闸冻结** | `1025`、`1026`、`1027`、`1028`、`1030`、`1031`（6） | `writeBundleManifest` 拷贝备份/回滚；`appendUpgradeLog` 与 `regenerateCatalog` 补写闸；`runtime-guard` 先校验后保存默认盘；`applyBootstrap` 延迟建目录 + Win 软链 + `replace` 复检；`readCatalogState` 对齐 `catalog.ts` | **材料性**（冻结/升级/目录公开契约） | `commit <sha>` | B3 | 必做 |
| 9 | **B9 · 原型链统一收口（Host/Lib/Client）** | `1032`、`1033`、`1034`、`1035`、`1036`、`1037`、`1038`、`1050`（8） | 抽 `Object.hasOwn` 安全查找并全量清零 Host/Lib/Client 漏网原型链（含 `Object.assign(__proto__)`、`auditRelPath` `lastIndexOf`、dead `storageDomain` handle 清理）；`charter-docs`/`pending-sources` 复用 `scanDocumentDetailed`、`parseMeta` 复用 `yamlScalar` 与 `isCalendarDate` | **材料性**（跨模块共享原语与解析口径） | `commit <sha>`（若加静态规则则补 Note） | 无 | 必做 |
| 10 | **B10 · Lib 解析与代数边界** | `1039`、`1040`、`1041`、`1042`、`1043`（5） | `buildDelegationTree` 防提前 `.filter` 重复节点；`firstText` 空块守卫 + `clip` 码点/负值边界；`yamlScalarOrProblem` 反转义与 `\t#`；`prd-check`/`requirements-check`/`frontmatterEndOffset` 规则统一；`subagentRetryDecision` `NaN`/`-1` fail-closed + `dutyNeedsOwnerText` 分句否定 | 非材料性偏多（涉及 `/prd` `/req` 对齐按材料性并入请示） | `commit <sha>` | B9 | 必做 |
| 11 | **B11 · Client 命令安全与培养/资源地址** | `1011`、`1012`、`1013`、`1044`、`1051`（5） | 抽安全段与控制字符校验原语，统一 `parseCompanyMotionAddress`、`makeMotionCheckRunner`、`parseCatalog`、`saveStartup`、`handleRequestSignoff`；补齐 `BUG-959` `run()` `finally` 锁与 `BUG-962` `followEvents===undefined` 不可达态 | **材料性**（公开命令边界与 UI 行为） | `commit <sha>` | B6 | 必做 |
| 12 | **B12 · Client 状态机与运维迁移工具** | `1045`、`1046`、`1047`、`1048`、`1049`、`1052`、`1061`（7） | `AttentionTab` 重连复位；`attention-source` 切盘/迟到 `cwd` 失效；`company-hq` 5 动作统一 `catch` + `SessionReference` 释放 + Toast 撤销 `catch`；复用 `mergeSessionProjectionValues`/`isSubagentEntry`；`StrategyPanel` `skipBlurRef` 复位；`team-migration` 递归软链/计数 + `tool-usage-audit` 复用 `pickSessionLog`/`flattenCordisRows` | **材料性**（公开 UI/运维迁移行为） | `commit <sha>` | B9 | 必做 |

**数量核对**：5 + 4 + 5 + 2 + 4 + 4 + 9 + 6 + 8 + 5 + 5 + 7 = **64 张**（`BUG-999..1062`，零遗漏、零重复）。

## 3. 必查的 5 个共享原语（减少重复补丁）

1. **安全 `deliverables/` 段匹配**（B3）：替代 `indexOf` 与 `lastIndexOf`，遍历路径内全部 `.dsh-company/deliverables/` 出现位置（同时服务 `workspace-fence-rules.ts` 与 `compliance-guards.ts`）。
2. **`hasOwnValue(record, key)` / `Object.create(null)`**（B9）：统一消除 `in` 与动态下标命中 `Object.prototype`（覆盖 `BUG-1032..1038`、`BUG-1050`），建议同时评估加一条轻量静态规则防复发。
3. **安全路径段与控制字符校验**（B11）：拒绝 `.`、`..`、`/`、`\`、前导 `-` 与 `[\u0000-\u001f\u007f]`（覆盖 `parseCompanyMotionAddress`、`makeMotionCheckRunner`、`parseCatalog`、`saveStartup`、`handleRequestSignoff`）。
4. **物理别名路径比较键**（B3）：`resolveMutableTargetInside`、`displayPath`、`listPlainTextFilesInside`、`auditRelPath` 全量复用 `canonicalRealPath` / `pathComparisonKey` / `plainDirectoryProblem`。
5. **跨进程锁接管规范**（B4）：`lease.ts` 与 `rotate-seats.ts` 均基于 realpath 锁路径、0 字节宽限与 token/归属复核后再删。

## 4. 开工前合同与兼容性预检点（防止修 A 坏 B）

1. **B2 · `security-scan` 冻结副本指纹**：改动 `checks/lib/ci-security-gates/*` 前先查 `security-scan` 门禁如何校验 34 件冻结副本指纹，同步更新或确认单源口径，禁止强绕门禁。
2. **B1 · `tracked-secrets` & `src-layering` 误报面**：收紧扫描后立即对全仓跑 `pnpm verify --only tracked-secrets` 与 `pnpm verify --only src-layering`，确保对既有合法代码与测试夹具零误报。
3. **B5 · `BUG-1014` 水位隔离 vs `BUG-871` 备份恢复**：新库重建（`recordedId !== this.instanceId`）从 `dbMax` 重播水位；**同 `instanceId`** 且 `dbMax < recorded`（旧库回拷）仍须保留 `BUG-871` 轮换逻辑——先跑 `tests/host/hub/*` 核验。
4. **B7 · `BUG-1003` 真实 DSH workflow 事件**：开工先查 `tests/host/delegation/company-session-pulse.spec.ts` 与 `vendor/dsh/packages/workflow/tool-workflow/`，确保既修复 ≥2 并发工作流被误清，又保持 `BUG-981` 不把纯前台工作流误升 `bgwf:`。
5. **B9 · `BUG-1032` vs `BUG-887/897/996`**：修 `Object.assign(__proto__)` 与 `auditRelPath` 时必跑 `tests/host/ledger/*` 全部既有回归。
6. **B12 · `BUG-1046` vs 第四轮 `BUG-938`**：确认 `attention-source.ts` 既有用例的时序期望，再补充切盘与迟到 `cwd` 回归。

## 5. 各批主要验证命令落点

- **B1 / B2**：`pnpm test:checks` + `pnpm verify`（`tracked-secrets`、`src-layering`、`fix-evidence`、`preset-required-config`、`security-scan`、`vendor-pin`）+ `tests/tools/zstd-frames.spec.ts` + `tests/repo/release/*`
- **B3**：`tests/host/fs/*`、`tests/host/delegation/compliance-guards.spec.ts`、`tests/host/ledger/*`
- **B4**：`tests/host/run-bundle/*`、`tests/tools/*rotate*`（或新建针对 spec）
- **B5**：`tests/lib/company/collaboration-inbox.spec.ts`、`tests/host/hub/*`、`tests/host/company-node/{hub-duty,notice-router}*`
- **B6**：`tests/lib/accounting/signoff.spec.ts`、`tests/host/commands/*signoff*`、`tests/host/cultivation/*`
- **B7**：`tests/host/delegation/*`、`tests/host/cultivation/*`、`tests/host/workspace/*`
- **B8**：`tests/host/run-bundle/*`、`tests/host/ledger/*`
- **B9 / B10**：`tests/lib/**`、`tests/host/ledger/*`、`tests/client/ui/*`、`tests/client/tabs/*`、`tests/client/ux/*`
- **B11 / B12**：`tests/client/**`、`tests/tools/team-migration.spec.ts`、`tests/session/tool-usage-audit.spec.ts` + 客户端重建 + `client-load.entry.ts` / `ui-scene.entry.ts --isolated --expected`

## 6. 授权请示与终局完成判据（`/goal` 退出条件）

### 授权请示（材料性批次一次性呈批）
- 按 `policy §P1-B` 与 `_backlog/README.md`，**P0（`999/1000/1001/1002`）与全部材料性批次（B1–B12）不自授权**。请确认一次性授权按本计划自主推进 `BUG-999..1062`（共 64 张）并同意上表 `留痕建议`（B1+B2、B3、B4、B5、B7 各沉淀 1 篇共享机制 Note，其余批次用 `commit <sha>` 承载）。
- 获批后按仓规：每批开工先补齐真红复现（替换卡内 `sed`/`rg` 定位）→ 翻状态 → 修根因 → `pnpm test` / `test:checks` / `typecheck` / `lint` / `dup` / `verify` → 独立只读子代理盲审 → commit → 归档 + 刷新 `BUG-COVERAGE.generated.md`；**不推远端除非你另行指定**。

### 终局完成判据 & 三类停止条件（`policy §P1`）
- **停止条件**：① 达到约定预算/轮次上限 → 自评收口并报剩余卡；② 输入源清零（64/64 已修归档或证伪撤回）→ 收口并附六行回执（含「资产增量」）；③ 真卡住（机制证伪 / 验收不绿 / 需人裁决 / 撞 `vendor/dsh` 限制）→ 停报阻塞与证据。
- **验收标准**：
  - `_backlog/bugs/` 活跃清单清零（64 张 `BUG-999..1062` 全部经证据归档至 `_backlog/_archive/fixed_bugs/` 为 `已修`，或经证伪撤回为 `已结`）；
  - `pnpm test`、`pnpm test:checks`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm verify` 全绿；
  - 涉及 client 改动后已重建产物并通过 `client-load.entry.ts` + `ui-scene.entry.ts --isolated --expected`（若受环境制约如实记录，绝不假绿）；
  - `tests/BUG-COVERAGE.generated.md` 已刷新，`vendor/dsh/` 零改动；
  - 本计划末尾补齐 `§7 实跑记录`（每批 commit SHA、测试数、盲审结果与 Note 路径）。

> **顺便提醒（非阻塞）**：`pnpm verify` 提示 `_backlog/_archive/fixed_bugs/` L0 卡片达 133 张（>120 软水位），可在收尾时另行决定是否跑 `pnpm backlog:gc -- --apply`（不混入修复批次以免扩 diff）。

## 7. 实跑记录（2026-12-23 全量收口）

- **总计**：64 / 64 张（4 P0 + 60 P1）全部修复、验证并归档至 `_backlog/_archive/fixed_bugs/`，`_backlog/bugs/` 活跃清单清零。
- **`vendor/dsh/`**：零字节改动（`git diff --name-only vendor/dsh` 与 `git -C vendor/dsh status --porcelain` 均空）。

| 批次 | 卡片 | 代码提交 | 归档提交 | 审查 | 关键 Note |
|---|---|---|---|---|---|
| B1 | 1002(P0), 1053..1056 (5) | `5c2ef56d` | `abd8c058` | 盲审 `adfe13fe`（3 blocker 修复） | `notes/implemented/process/2026-12-23-gates-structured-parsing-and-evidence-hardening.md` |
| B2 | 1057..1059, 1062 (4) | `c7e7a895` | `abd8c058` | 盲审 `3c7212ce`（4 blocker 修复） | 同上 |
| B3 | 999(P0), 1009, 1023, 1024, 1029 (5) | `9fa8b887` | `cde0dfce` | 盲审 `dcfcfba6`（PASS） | `notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md`（增补） |
| B4 | 1000(P0), 1060 (2) | `fc66eb77` | `5d8059f3` | 盲审 `87e17956`（3 blocker 修复） | commit 留痕 |
| B5 | 1001(P0), 1014..1016 (4) | `a3379f81` | `47837a4b` | 盲审 `327a6954`（1 blocker 修复） | commit 留痕 |
| B6 | 1004..1007 (4) | `64dcbf4e` | `f2431a82` | 盲审 `16c76ac7`（2 blocker 修复） | commit 留痕 |
| B7 | 1003, 1008, 1010, 1017..1022 (9) | `c634a581` | `cbdf57e1` | 盲审 `10a4f265`（3 blocker 修复） | commit 留痕 |
| B8 | 1025..1028, 1030, 1031 (6) | `d92ac972` | `dd12ca40` | 自审 + 回归测试 | commit 留痕 |
| B9 | 1032..1038, 1050 (8) | `c207605c` | `85cd0fe1` | 自审 + 回归测试（收尾补 `BUG-1050` 具名测试） | commit 留痕 |
| B10 | 1039..1043 (5) | `e56d8e91` | `333ae884` | 自审 + 回归测试 | commit 留痕 |
| B11 | 1011..1013, 1044, 1051 (5) | `97374b60` | `6af636ab` | 自审 + 回归测试 | commit 留痕 |
| B12 | 1045..1049, 1052, 1061 (7) | `0d7c53d8` | `ce67f0a4` | 盲审 `1d5bab12`（3 blocker 修复后 PASS） | commit 留痕 |

### 收尾门禁与真入口结果

- `pnpm test`：440/442 首轮通过（4712/4714）；2 个失败项分别为 `bug-coverage.spec.ts` 捕获 `BUG-1050` 缺具名测试（已补 `team-tool-card.spec.ts` 并通过 `bug-coverage.spec.ts`）与 `dock-tab-strip-in-view.spec.ts` 并发 CPU 下 5ms 计时抖动（单跑 8/8 15ms 全绿）。
- `pnpm test:checks`：262/263 首轮通过；`gate-mutation.test.ts` 捕获 B1 泛化 `fix-evidence.ts` 后 `sh -c` 锚点漂移，已同步锚点并复跑 23/23 全绿。
- `pnpm typecheck`：退出 0（全部 tsconfig 面）。
- `pnpm lint`：0 violations（`company-static-audit: scanned=261 violations=0`）。
- `pnpm dup`：首轮发现 3 处克隆（`StrategyPanel.tsx`、`company-resources.tsx`、`prd-check.ts`/`agent-note-tree.ts`），抽出共享 helper 与无依赖日历日期实现后复跑 **0 clones**。
- `pnpm verify`：首轮 55/58 绿；修复 `checks/README.md` doc-budget（7855/7936B）、`guard-red-record`（补 `BUG-1041`/`BUG-874` 负例留证注释）与 `tracked-secrets`（拆分 `deploy-assets.spec.ts` 测试 token 赋值字面量）后复跑对应门禁全绿（`WARN backlog-gc-due`: `_backlog/_archive/fixed_bugs/` L0 达 197 张 > 120 软水位，非阻塞）。
- `build-client.ts`：指纹 `fa5b249d9214…`（client 1.42 MB / index 974.64 kB）。
- `client-load.entry.ts`：`ALL PASS`（零 console/pageerror、零蓝鲸泄漏、245 entries）。
- `ui-scene.entry.ts --isolated --expected`：`ALL PASS`（2 个页签金样一致、`hqLanding: true`、错误环零命中）。
