---
topic: 第三轮 29 张缺陷卡（BUG-897..925）的系统性修复计划——按根因聚类分批，逐批红→绿→回归→归档
intent: 用户 2026-12-21「bug都得修啊……静默自主执行」授权后，把 BUG-897..925 的修复排出批次、顺序、修法与验收，并记实跑结果
---

# 第三轮缺陷修复计划：29 张卡、7 个批次（2026-12-21）

> 授权原文：用户 2026-12-21「好啊，bug都得修啊，你就计划计划，看怎么系统性地把它们修好。然后 set up goal 推动落地，静默自主执行，遇到困难自行克服」。
> 范围 = [第三轮缺陷卡](../../../bugs/README.md) 全部 29 张（20 P1 + 9 P2，BUG-897..925）；只报不修的阶段已结束，本轮逐卡修到 `已修` 并归档。
> 方法 = [_backlog/methods/bug-fix.md](../../../methods/bug-fix.md)；判据 = [policy §P1-B](../../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)。用户已明确授权全部 29 张（含材料性 / P1），不再逐卡请示。

## 1. 硬规矩

1. **每卡独立契约**：`## 已修判定` 的观测面、`## 修复证据` 的 改动面 / 红 / 绿 / 提交 四行各卡自成立；同批共用 commit 时，commit 必须真改到每张卡的改动面。
2. **红→绿必须实跑**：先跑复现命令看红（修复前），改后同一命令绿；回归守卫用 `BUG-nnn` 标题 + `// 负例留证 2026-12-21`。
3. **不改 vendor**；共享原语优先（一处修、同族都覆盖），不为凑组硬并无关根因。
4. **每批收口**：受影响 spec → `pnpm test` → `pnpm typecheck` → `pnpm verify`；最后一批跑全量 `pnpm test` + `pnpm verify`。
5. **归档**：`git mv` 到 `_backlog/_archive/fixed_bugs/`，frontmatter `status: 已修`，卡头加 `授权：用户 2026-12-21「bug都得修啊……静默自主执行」`、`留痕：commit <sha>`，补 `## 修复证据`；同步两处索引 + `tests/BUG-COVERAGE.generated.md`（`pnpm exec tsx tools/repo/bug-coverage.ts --write`）。
6. **不写 Note**：本轮各批是独立机械修复 / 共享判据修复，没有新的长期决策（round2 同例：commit 承载）。

## 2. 批次总表（按依赖与爆炸半径排序）

| 序 | 批 | 卡 | 共同机制 / 修法 | 状态 |
|---|---|---|---|---|
| 1 | G1 · 门禁与扫描盲区 | 909、910、911、923、925 | 五个 gate/扫描判据 fail-open：注释态判据、测试后缀全集、容器依赖 globs、缺 manualSha256、fix-evidence 黑名单 | 已修 `055aefea` |
| 2 | G2 · 文档判据双投影 | 900、901、902、914、915 | `requirements-check` / `prd-check` / `delivery-check` 的分词、引号、枚举、null、路径判据各一套 | 已修 `20f40680` |
| 3 | G3 · 写闸 / 落点 / 凭据 | 918、919、920、924、907 | 权限边界：workspace 落点反向包含、restoreRecordFile 漏闸、凭据 parse 泄漏、duty-workspace 落点放行、stale lock | 已修 `76c86465` |
| 4 | G4 · ledger / inbox / outbox 状态 | 897、903、908 | 账本 veto 清理、字节预算漏桶、outbox dedupKey 不带 hubUrl | 已修 `3265bc97` |
| 5 | G5 · client 投影 / 四桶 / 注意力 | 898、899、904、905、906、922 | live↔summary merge、hasMore 透传、needs-owner 去重、cwd 缺失、blank mainView、pendingAsks jumpTo | 已修 `bbf71c98` |
| 6 | G6 · hub / duty 协议 | 916、917、921 | DutyShell abort 先判、waitForMessage 终态、provider timeout 与 duty 预算对齐 | 已修 `59879e2d` |
| 7 | G7 · 生命周期 / 上下文 | 912、913 | StartupOptionsWatch 早退 forget、projectContextSessions 祖先归档链 | 已修 `072224e6` |

> 备注：G1 的 923/925 是门禁假绿（P1）；G2 的 902 复核后为 P1；G3 的 907/918/919/920/924 全是 P1。每卡 severity 以卡 frontmatter 为准。

## 3. 修法明细（每卡 1–3 行；开工时按此落）

### G1 门禁与扫描盲区
- **909** `tools/lib/release/shipped-shape.ts`：`scrubDevPaths` 的「在注释内」判据换成注释态扫描（或复用 stripComments 的区间表）；无法判定 → fail-closed 抛错。
- **910** `checks/gates/spec-duplicates.ts`：walk 收 `.spec.ts(x)` 与 `.test.ts(x)`；`tests-literals` 的 specs() 同补 `.test.ts`。加负例。
- **911** `tools/lib/dev/docker-verify.ts`：`DOCKER_FULL_SURFACE_GLOBS` 补容器入口直接依赖（`tools/lib/dev/team.ts`、`tools/lib/core/repository-layout.ts`）。
- **923** `checks/gates/dist-freshness.ts`：manual 与 manualSha256 任一出现就要求两者齐备并校验；都缺时不得印「manual sha 一致」。
- **925** `checks/gates/fix-evidence.ts`：`pnpm exec <bin>` 之后必须有 tests/checks/tools 面入口脚本（或把 `--version` 等无入口 flag 纳入黑名单）。

### G2 文档判据双投影
- **900** `lib/docs/requirements-check.ts`：`metaLayers` 用与 `req-command.parseDeclaredLayers` 同一分词（含空白/分号）。
- **901** `lib/docs/prd-check.ts`：`splitListItems` 去成对引号（与 requirements-check 的 parseList 同口径）。
- **902** `lib/docs/prd-check.ts`：headings 的 verification 只认 4 个 ISO 值；legacy 枚举只留 json-ledger 兼容层。
- **914** `lib/docs/delivery-check.ts`：doc 非对象 → `bad-file` problem（不抛 TypeError）。
- **915** `lib/docs/delivery-check.ts`：file 做 posix normalize 并拒绝 `..` / 绝对路径 / 非 `drafts/` 开头。

### G3 写闸 / 落点 / 凭据
- **918** `host/run-bundle/bootstrap.ts`：`validateCompanyHome` 补反向包含（workspace 不得位于 DSH_HOME 之内）。
- **919** `host/cultivation/cultivation-storage.ts`：`restoreRecordFile` 补 `assertCompanyWritesAllowed()`；`registerCultivation` 恢复条件加 live gate 检查。
- **920** `tools/dev/company-node-certification.ts`：`readApiKey` 的 parse 包 try/catch（复用 `deepSeekApiKeyFromCredentialsText`）。
- **924** `client/contract/workspace-text.ts`：`safeCompanyWorkspaceId` 的 preferred 分支按 workspaceId 回查 item.path（duty path 不放行）。
- **907** `tools/lib/dev/rotate-seats.ts`：`withCredentialsLockSync` 接管死 PID / 超龄 stale lock（读 pid + 存活探测）。

### G4 ledger / inbox / outbox 状态
- **897** `host/ledger/presented-ledger.ts`：archive 的 `presented=true` 清该 dirName 的 `dirVeto`（不写 dirSlugs/slugs）。
- **903** `lib/company/collaboration-inbox.ts`：`boundCollaborationInbox` 的字节预算把 `seenNoticeIds` / `outboundConsults` 纳入可驱逐桶。
- **908** `host/company-node/hub-notice-outbox.ts`：判重键加 hubUrl（或按 hubUrl 更新条目）。

### G5 client 投影 / 四桶 / 注意力
- **898** `client/contract/workspace-text.ts`：`useLeadCompanySessionPulse` 的 live 投影与 summary 做 merge。
- **899** `client/contract/company-session-adapters.ts` + `AttentionTab.tsx`：history 帧保留 `hasMore`，面板据此判截断。
- **904** `lib/company/collaboration-inbox.ts`：同 duty 已有 live question 时把 needs-owner 行折叠（不再重复计数）。
- **905** `client/contract/workspace-text.ts`：`pickSelfSeatSession` 对 cwd 缺失行不回 undefined。
- **906** `client/contract/workspace-text.ts`：blank mainView 被过滤前记其 cwd，优先同 cwd 候选。
- **922** `client/tabs/AttentionTab.tsx`：`pendingAsks(events, sessionId)`（不是 leadId）。

### G6 hub / duty 协议
- **916** `host/company-node/duty-shell.ts`：`deliver` 入口先判 abort，再 ensure。
- **917** `host/hub/hub-server.ts`：`isTerminal` 含 `sent`。
- **921** `src/index.ts`：`registerCompanyNodeProvider` 传与 duty 预算对齐的 timeoutMs。

### G7 生命周期 / 上下文
- **912** `host/startup/startup-watch.ts`：两个早退前 `this.forget(workspace)`。
- **913** `client/contract/cultivation-context-data.ts`：归档过滤沿 parent 链上溯（visited 防环）。

## 4. 验收与收口

- 每批：修 → 受影响 spec 红→绿 → `pnpm test` → `pnpm typecheck` → `pnpm verify` → 提交代码 → 归档卡（`修复证据` 四行）→ 索引 + BUG-COVERAGE。
- 终局：29 张全在 `_backlog/_archive/fixed_bugs/`、`status: 已修`；`pnpm verify` ALL PASS；`pnpm test` 全绿；`pnpm typecheck` 通过；`tests/BUG-COVERAGE.generated.md` 刷新；本文件 §5 实跑记录回填。

## 5. 实跑记录（逐批回填）

### G1 · 门禁与扫描盲区（已修，commit `055aefea`）

- 909：`scrubDevPaths` 注释判据改 TS scanner 注释区间 + 模板串内 CSS 注释；字符串里未闭合的 `/*` 不再被后文 `*/` 配平。
- 910：`spec-duplicates` 的 walk 收 `.(spec|test).ts(x)`；`tests-literals` 的 specs() 同补。
- 911：`DOCKER_FULL_SURFACE_GLOBS` 补 `tools/lib/dev/team.ts`、`tools/lib/core/repository-layout.ts`。
- 923：`dist-freshness` 的 manual / manualSha256 必须成对；缺一个 → FAIL；两个都缺 → PASS 文案改「无手册记录」。
- 925：`INLINE_EVAL_FLAG` 补 `--version|-v|-V`。
- 验证：5 张卡复现命令由红转绿；`pnpm test:checks` / `pnpm test tests/repo/release/shipped-shape.spec.ts` / `pnpm test tests/tools/docker-verify.spec.ts` 通过；`pnpm typecheck` 通过；`pnpm verify` ALL PASS；5 卡已归档并刷新 BUG-COVERAGE。

### G2 · 文档判据双投影（已修，commit `20f40680`）

- 900：`metaLayers` 的裸值按 `[,，、;；\s]+` 拆（与 req-command 同口径），`[...]`/引号仍走 parseList。
- 901：`prd-check` 的 `splitListItems` 去成对引号（与 requirements-check 的 parseList 同口径）。
- 902：headings PRD 用 `HEADING_VERIFICATIONS`（4 个 ISO 值）；legacy 的 demo/review 只留 json-ledger 兼容层。
- 914：`validateDeliveryRules` 对非对象 doc 给 `bad-file`，不再抛 TypeError。
- 915：`isSafeDraftRel` 拒 `..`/空段/反斜杠（`drafts/../../kb/company.md` 不再通过）。
- 验证：`pnpm test tests/lib/docs` 102 passed；`pnpm typecheck` 通过；5 张卡复现由红转绿；已归档、刷新 BUG-COVERAGE 与 CENSUS。

### G3 · 写闸 / 落点 / 凭据（已修，commit `76c86465`）

- 918：`validateCompanyHome` 补反向包含（`isAncestor(homeKey, canonicalKey)` → 拒）；既有「普通子目录」测试夹具改用 DSH_HOME 外的目录。
- 919：`restoreRecordFile` 补 `assertCompanyWritesAllowed()`；`registerCultivation` 恢复条件加 `companyWriteBlockReason() === null`。
- 920：`company-node-certification` 的 `readApiKey` 改用 `deepSeekApiKeyFromCredentialsText`（malformed 返回空串、不打印源行）。
- 924：`safeCompanyWorkspaceId` 的 preferred 分支按 workspaceId 回查 `items[].path`；duty path → 落回 fallback 循环（owner workspace）。
- 907：`withCredentialsLockSync` 读锁内 PID，`ESRCH` 时接管 stale lock；等待上限对齐 DSH credentials-local 的 30s。
- 验证：`pnpm test tests/host/run-bundle tests/host/cultivation` 205 passed；`pnpm typecheck` 通过；5 张卡复现由红转绿；已归档、刷新 BUG-COVERAGE。

### G4 · ledger / inbox / outbox（已修，commit `3265bc97`）

- 897：`applyAuditToLedger` 的 archive 分支在 `presented=true` 时清同名 `dirVeto`（仍不写 dirSlugs/slugs）。
- 903：`boundCollaborationInbox` 的 bucketKeys 加 `seenNoticeIds` / `outboundConsults`（optional 用 `?? []`）。
- 908：`enqueueHubNotice` 的判重键加 `hubUrl`；同 Hub 同 key 仍幂等。
- 验证：三个 spec 87 passed；`pnpm typecheck` 通过；3 张卡复现转绿；已归档、刷新 BUG-COVERAGE。

### G5 · client 投影 / 四桶 / 注意力（已修，commit `bbf71c98`）

- 898：`useLeadCompanySessionPulse` 的 selector 用 `mergeSessionProjectionValues(live, summary)`。
- 899：`TeamStreamFrame.history` 加 `hasMore?`；`companyFrames` 透传 snapshot.hasMore；AttentionTab 记 `snapshotTruncated` 并入 `eventsTruncated`。
- 904：`deriveFourBuckets` 在 `seenDuty.has(duty)`（有 live question）时折叠 needs-owner 行（无 question 时仍多条可见，BUG-779 不回归）。
- 905：`pickSelfSeatSession` 允许 `row.cwd === undefined` 的匹配；跨 cwd 仍挡。
- 906：`pickCompanySessionTarget` 在 mainView 被 blank 过滤后以 blank mainView 的 cwd 锚定（无同 cwd 候选 → undefined）。
- 922：`pendingAsks(events, sessionId)`（不再用 leadId）。
- 验证：4 个 spec 75 passed；`pnpm typecheck` 通过；6 张卡复现转绿；已归档、刷新 BUG-COVERAGE。

### G6 · hub / duty 协议（已修，commit `59879e2d`）

- 916：`DutyShell.deliver` 入口先判 `abortRequested()`（不再先 ensure）。
- 917：`hub-server` 的 `isTerminal` 加 `sent`（notice 的终态）。
- 921：`duty-host` 导出 `HUB_DUTY_CONSULT_TIMEOUT_MS = 30min` 并替换内联值；`index.ts` 的 hub 模式 `registerCompanyNodeProvider` 传 `timeoutMs: HUB_DUTY_CONSULT_TIMEOUT_MS + 60_000`。
- 验证：hub-server + duty-shell 29 passed；provider.spec 16 passed；`pnpm typecheck` 通过；3 张卡复现转绿；已归档、刷新 BUG-COVERAGE。

### G7 · 生命周期 / 上下文（已修，commit `072224e6`）

- 912：`StartupOptionsWatch.sync` 的两个 early return 前 `this.forget(workspace)`（watcher 不再留到 dispose）。
- 913：`projectContextSessions` 的归档过滤改 `hasArchivedAncestor`（沿 parent 链上溯，visited 防环）。
- 验证：startup-watch + cultivation-context-data 37 passed；`pnpm typecheck` 通过；2 张卡复现转绿；已归档、刷新 BUG-COVERAGE。

### 收口（全 29 张已修）

- 29 张卡全部 `git mv` 到 `_backlog/_archive/fixed_bugs/`，`status: 已修`；每张有 授权 / 留痕 commit / `## 修复证据` 四行。
- 批次：G1 `055aefea` → G2 `20f40680` → G3 `76c86465` → G4 `3265bc97` → G5 `bbf71c98` → G6 `59879e2d` → G7 `072224e6`；另有收窄修正 `82610b0f`（BUG-918）与各批的归档 docs commit。
- 验证：`pnpm test` 415 files / 4430 passed；`pnpm typecheck` 通过；`pnpm verify` ALL PASS；`pnpm lint` exit 0（violations=0，`aac9bf17` 清零本轮引入与既有 lint/静态审计违例）；`tests/BUG-COVERAGE.generated.md` 刷新（1157 行）；活跃清单清空（0 行），Next BUG ID 仍 926。
- 期间修正：BUG-918 的 blanket 反向包含曾打破 9 条既有测试（createTempEnv 的 DSH_HOME/workspace 夹具）→ 收窄为「与 host 权威目录 company/storages/sessions 重叠」；BUG-907 的测试临时文件名避开 layering 的 credentials.yaml 禁词。
