---
topic: 第五轮 52 张缺陷卡（BUG-947..998）的系统性修复计划——按根因聚类分 10 批，逐批红→绿→盲审→回归→归档
intent: 把 BUG-947..998 按共享根因、依赖顺序与爆炸半径拆成 10 个可执行批次，写清修法、测试资产、盲审点、归档契约与 /goal 启动条件；本文件本身不代表已授权实施
---

# 第五轮缺陷修复计划：52 张卡、10 个批次（2026-12-22）

> 范围 = [活跃缺陷清单](../../../bugs/README.md) 全部 **52 张**（`3 P0 + 37 P1 + 12 P2`，`BUG-947..998`）。
> 状态：**已全部完成（52 / 52 已修并归档）**（2026-12-22，提交 `ddc9f80d..342691a6`）。
> 方法 = [_backlog/methods/bug-fix.md](../../../methods/bug-fix.md)；判据 = [policy §P1-B](../../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) 与 [§P5](../../../../docs/policy.md#p5-自主优先协议)。
> **排除项（防 scope creep）**：[第五轮研究 §5](2026-12-22-round5-bug-hunt-plan.md) 所列未入卡候补不并入本轮 52 张目标（发现新 P0 或确需联动才单独记录请示）。

## 1. 硬规矩（每批执行纪律）

1. **每卡独立契约**：`## 已修判定` 与 `## 修复证据` 四行（改动面 / 红 / 绿 / 提交）各卡自成立。同一 commit 覆盖多卡时，必须真改到每张卡的改动面。
2. **真红→真绿 + `fix-evidence` 可解析命令**：先在真实 vitest spec（或门禁脚本）里写回归用例并跑出红，再修根因并用**同一条** `pnpm exec vitest run <spec>`（或 `pnpm test:checks`）跑出绿；守卫标题带 `BUG-nnn` + `// 负例留证 2026-12-22`。**禁止**拿临时脚本或 `node --eval` 当修复证据。
3. **不改 `vendor/dsh/`**（零字节铁律）；遇合同争议或误报先像第四轮 `BUG-940` 一样核验既有测试与 `docs/contracts/`，确认非缺陷则走 `status: 已结`（撤回）而非硬改合同。
4. **独立盲审（§P5）**：`B1`（门禁增改）、`B2`（共享原语/跨模块收口）及培养/协作高危批次（`B3`–`B6`）提交前由无历史上下文的只读独立子代理按 `git diff` 盲审，blocker 清零后再归档。
5. **客户端重建**：凡改动 `packages/company-pack/src/client/` 的批次（`B2`、`B4`、`B9`），收口前必须重编客户端产物并跑对应客户端验证（`client-load.entry.ts` / `ui-scene.entry.ts --isolated --expected` 按改动面触发）。
6. **每批收口命令**：受影响 spec（红→绿）→ `pnpm test` → `pnpm typecheck` → `pnpm lint` → `pnpm verify` → `commit`（拿 SHA）→ `git mv` 归档卡（补 `## 修复证据`、`授权：`、`留痕：`、`审查：`）→ 更新 `bugs/README.md` 与 `fixed_bugs/README.md` → 刷新 `tests/BUG-COVERAGE.generated.md`（`pnpm exec tsx tools/repo/bug-coverage.ts --write`）。
7. **留痕（Note vs commit）**：多数批次是独立机械/边界修复，用 `commit <sha>` 承载；仅当修法沉淀出**新的长期跨模块不变量**时写 1 篇批次 Note（候选：`B1` 安全门禁 fail-closed 契约、`B4` 培养命令单一规则源；不强凑）。

## 2. 批次总表（按依赖与爆炸半径排序：先安全底座 → 共享原语 → 业务内核 → UI 与外围）

| 序 | 批 | 卡（P0/P1/P2） | 数量 | 共同机制 / 核心修法 | 前置依赖 | 预计盲审 | 状态 |
|---:|---|---|---:|---|---|---:|---|
| 1 | **B1 · 安全门禁与权威目录（P0 优先）** | `991(P0)`、`992(P0)`、`993(P0)`、`994(P1)`、`995(P1)` | 5 | 补齐 `DSH_HOME` 权威子目录；`ci-security-gates` 退出码 fail-closed、信任边界归 `register.jsonl`、空清单判 `UNDECIDABLE`；`fix-evidence` 全分支拦内联 eval 并归一化路径 | 无 | 已做 | 已修 `ddc9f80d` |
| 2 | **B2 · 共享 FS 围栏与原型链守卫** | `997(P1)`、`985(P1)`、`986(P1)`、`987(P1)` | 4 | 统一大小写路径比较键 + `lastIndexOf('deliverables/')` + `sanitizeHostPath` 忽略大小写；全仓 7+2 处普通字典 `in`/动态下标收敛为 `Object.hasOwn` / `isRoleId`；motion URI 拒 `.`/`..`/`\`/控制字符 | 无 | 自审 | 已修 `e5e58abf` |
| 3 | **B3 · 培养 Host 存储/日志/上下文内核** | `947(P1)`、`948(P1)`、`949(P1)`、`950(P1)`、`951(P2)`、`952(P2)`、`953(P2)`、`954(P2)`、`955(P2)` | 9 | `loadRecords` 区分 `ENOENT` vs `EACCES`；`recoverPendingRevoke` 缺失保留日志 + `lstat`；`readSessionContext` subagent 强制校验 `parentSessionId`；catalog 走驻留读；`lastIndexOf` + 延后 `create=true`；上下文往返自洽；enact 外层 catch CAS；`dedupKey` 哈希化；`Number.isFinite` 守卫 | B2 | 自审 | 已修 `788941a1` |
| 4 | **B4 · 培养 Client ↔ Host 命令往返与表单** | `956(P1)`、`957(P1)`、`958(P1)`、`959(P1)`、`960(P2)`、`961(P2)`、`962(P2)` | 7 | 代理对安全裁剪；共享 `label`/`role` 清洗；`CultivationCompose.submit` 进 `finally`；`openContextOf` 改 `Set` + `try/catch/finally` + scope 守卫；Client 补 `16000` body 上限与 `composeBody` 对齐；拒绝空格/`--`/裸 `\r`/走私 `--context=`；赞踩流真实 `reachable` + `history` 替换 | B3 | 自审 | 已修 `175ea0ef` |
| 5 | **B5 · 协作 `hub-docs` 同步与墓碑状态机** | `963(P1)`、`964(P1)`、`965(P1)`、`966(P1)`、`967(P1)`、`968(P1)` | 6 | `persistSyncedBaselines` 检查写入返回值；本地删仅认 `kind==='missing'`；双根并发脏改判冲突保留两边；无基线遇墓碑保守冲突（弃用跨机 `mtimeMs` 直比）；`getHubDocText` 返回 `{ version, sha256, text }`；`removeProjection` 成功后才写 `deleted:true` | B2 | 已做 | 已修 `6a7a1769` |
| 6 | **B6 · 协作 Hub / Outbox / Inbox 数据与租约** | `969(P1)`、`970(P1)`、`971(P1)`、`975(P1)` | 4 | `recoverClaimed` 加 fencing 且 `postResult` 拒绝覆盖已失败行；outbox `attempts` 非负整数夹紧 + 满额告警；`isSettledInboxEntry` 补 `'failed'` + 坏 `lastNoticeSeq` fail-closed；`pendingOwnerAnswers` 满 50 反压（不推进水位） | 无 | 已做 | 已修 `f63c6380` |
| 7 | **B7 · 协作 Duty / Consult / Notice Router 协议** | `972(P1)`、`973(P1)`、`974(P1)`、`976(P1)`、`977(P2)` | 5 | `ownerTextFallbackOrigin` 切新 consult 清 `lastText`；`duty-shell` 原子占位 + `threadTails` abort 竞争 + 只读查询代次；`notice-router` 去重与 `source` 幂等 + 统一 `consultId` 回退；`provider` 判 `ok===false` + `?wait=` 单次超时；`DutyGenerationBook` 跳全部已归档 + `hub-duty` 抛错补发失败回执 | B6 | 已做 | 已修 `f63c6380` |
| 8 | **B8 · 委派守卫 / 脉冲 / 工作流 / 席位** | `978(P1)`、`979(P1)`、`980(P1)`、`981(P1)`、`982(P2)`、`983(P1)`、`984(P1)` | 7 | `vp-eng` 防冒充复用 `canonicalRoleName`；3+ 列花名册全列识别 + 备注不误杀；失败 `subagent_retry` 不记 `done`；前后台 workflow 精确绑定；`approval/asked` 去重 + 清理孤儿 `workflowChildren`；`workflowRunRows` 限 `name==='workflow'` + `aborted`；`duty-tool-guard` `ctx.effect` + 空工作区拒绝 + `delegation-tree` 对齐 + `seat.ts` 收紧 `lead` | B2 | 已做 | 已修 `13ace731` / `c3fb189a` |
| 9 | **B9 · Client 接线 / 启动存储 / UI 状态** | `988(P1)`、`989(P1)`、`990(P2)` | 3 | `error-ring` 判 `result !== null`；`instance-guard` 判 `isRecord`；`startupStore` 作用域化 `lastFace`、`startupFaceFrom` 认 `eof:false`（顺手核验 `BUG-990` 内附带的 `board-decision`/`company-resources`/`picker-store` 关联点，拆清独立断言或明确留痕） | B2 | 自审 | 已修 `9f1e0121` |
| 10 | **B10 · 账本双 schema / 发布与工具解析** | `996(P1)`、`998(P2)` | 2 | `presented-ledger` 初始化 `dirSlugs` 保留旧 `slugs`、否决不写 `dirSlugs=true`、隔离 archive/live `dirVeto`（守住 BUG-887）；`release-ready` 异常兜底 + 精确版本边界；`board-decision` 否定词/`signoff` 首行 `[metric]`/`rotate-seats` POSIX 单引号 | B1 | 已做 | 已修 `342691a6` |

**合计**：5+4+9+7+6+4+5+7+3+2 = **52 张**（`BUG-947..998`，零遗漏、零重复）。

## 3. 分批修法要点与回归测试落点

### B1 · 安全门禁与权威目录（`991..995`）
- **`991`** `packages/company-pack/src/host/run-bundle/bootstrap.ts`：补齐 `DSH_HOME` 权威子目录（`profiles`、`skills`、`attachments`、`duty-workspace`、`llm-deepseek`、`liveshare`、`logs`、`cache`）。测：`tests/host/run-bundle/bootstrap.spec.ts`（或既有 `company-root` spec）。
- **`992`** `checks/lib/ci-security-gates/run-gates.ts`：`undN` 改为统计一切 `code !== EXIT.PASS && code !== EXIT.VIOLATION`。
- **`993`** `checks/lib/ci-security-gates/g-b1-artifact.ts`：`declaredHosts` 仅认受信 `register.jsonl`（不让 `manifest.net` 扩大授权）；`registerMalformed > 0` 判 `EXIT.UNDECIDABLE`。
- **`994`** `checks/lib/ci-security-gates/g-a2-secret-scan.ts`：`trackedOnly && (!tracked || tracked.size === 0)` 判 `EXIT.UNDECIDABLE`；`FIXTURE_SHAPE_RE` 仅匹配相对 `--target` 路径。
- **`995`** `checks/gates/fix-evidence.ts`：`INLINE_EVAL_FLAG` 下沉到所有分支（含 `node`/`tsx`/`npx`）并补 `-c`；`改动面` 与 `EVIDENCE_SURFACE` 先经 `posix.normalize`。
- **注意**：改动 `checks/lib/ci-security-gates/` 时先确认 `security-scan` 门禁的指纹同步契约（`verify` 会核对 34 件冻结副本指纹，勿破坏）。测：`tests/checks/fix-evidence.test.ts`、`tests/checks/ci-security-gates-round2.test.ts`、`checks/lib/ci-security-gates/negative-tests.sh` + `pnpm test:checks`。

### B2 · 共享 FS 围栏与原型链守卫（`997, 985, 986, 987`）
- **`997`** `host/fs/safe-file.ts`、`host/fs/workspace-fence-rules.ts`、`lib/shared/path-sanitize.ts`：抽共享路径比较键供 `isInside`/`hasSymlinkBetween`/`hostOwnedWorkspaceWrite` 共用；`deliverableMarker` 改 `lastIndexOf`；`HOST_ROOTS` 在大小写不敏感平台支持 `/i`。
- **`985` & `986`** `client/ux/signoff-card.tsx`、`company-hq.tsx`、`company-turn-tail.tsx`、`contextual-actions.tsx`、`tabs/company-tabs.tsx`、`session-chrome.tsx`、`ambient-chrome.tsx`、`contract/deliverables-index.ts`、`tabs/LedgerTab.tsx`：统一引入/复用 `hasOwn` helper（或 `isRoleId`），清零原型链命中。
- **`987`** `client/contract/resource-addresses.ts`、`client/ux/company-resources.tsx`：`parseCompanyMotionAddress` 拒绝 `.`、`..`、`\`、前导 `--`、控制字符。
- **验证**：`tests/host/fs/*`、`tests/client/contract/*`、`tests/client/ux/*`、`tests/client/tabs/*` + 客户端重建。

### B3 · 培养 Host 内核（`947..955`）
- 重点拆 3 个子提交或同批独立断言：① 存储与恢复（`947`, `948`, `951`, `953`）；② 上下文权限与往返（`949`, `950`, `952`）；③ `dedupKey` 与 `NaN` 守卫（`954`, `955`）。
- 开工前核查：`952` 写读两端共享 `normalizeContextItem`（确保 `turn >= 0`、`title <= 200`、`at <= 64` 且落实 `CONTEXT_RECORD_MAX_BYTES`）。
- **验证**：`tests/host/cultivation/*` + `tests/lib/cultivation/*`。

### B4 · 培养 Client ↔ Host 命令往返与表单（`956..962`）
- 先建共享辅助（码点安全截断、去控制字符与 `label`/`role` 裁剪、`body <= 16000` 校验、`contextToken` 禁空白/flag），再同步修 `CultivationCompose.tsx`、`use-cultivation-board.tsx`、`inline-coaching-overlay.tsx`、`cultivation-data.ts`、`company-hq.tsx`。
- **附加高杠杆测试**：在 `tests/client/contract/` 下补一条轻量 `cultivation-actions` Printer↔Parser 往返矩阵（emoji 边界、`\r\n`/`\r`、空格/`--` ID、`--context=` 注入、16001 字 body）。
- **验证**：`tests/client/cultivation/*`、`tests/client/contract/*` + 客户端重建 + `ui-scene` 冒烟。

### B5 · 协作 `hub-docs` 同步与墓碑（`963..968`）
- 围绕 `host/company-node/hub-docs.ts` 一次性收口 6 个机制：写返回值校验 + 按根追踪 `lastSerialized`（`963`）、仅 `kind==='missing'` 推墓碑（`964`）、双根脏改冲突入 `blockedPull`（`965`）、无基线遇墓碑保守冲突不比跨机时钟（`966`，**开工前先核对既有 `hub-docs.spec.ts` 墓碑重建测试**）、`getHubDocText` 返回完整 `{ version, sha256, text }`（`967`）、`removeProjection` 成功后才置 `deleted:true`（`968`）。
- **验证**：`tests/host/company-node/hub-docs.spec.ts`（含双根并发、symlink、`EACCES`、时钟偏移、list/get 竞态回归）。

### B6 · 协作 Hub / Outbox / Inbox 数据与租约（`969, 970, 971, 975`）
- **`969`** `hub-store.ts` + `hub-server.ts`：`recoverClaimed` 增可选 fencing（检查现有调用方兼容性，默认不误杀未过期他 worker 租约）且 `postResult` 对已 `failed` 行收到 `ok:true` 抛 409 conflict。
- **`970`** `hub-notice-outbox.ts`：`attempts` 强制非负安全整数、退避指数夹紧 `[0, 10]`、满 `OUTBOX_LIMIT` 显式上报/拒绝静默吞通知。
- **`971` & `975`** `lib/company/collaboration-inbox.ts` + `host/company-node/notice-router.ts`：`isSettledInboxEntry` 补 `'failed'`；坏 `lastNoticeSeq` fail-closed；`pendingOwnerAnswers` 满 50 反压（返回未入队信号，调用方暂不推进水位）。
- **验证**：`tests/host/hub/*`、`tests/host/company-node/hub-duty.spec.ts`、`tests/lib/company/collaboration-inbox.spec.ts`。

### B7 · 协作 Duty / Consult / Notice Router 协议（`972, 973, 974, 976, 977`）
- 集中修复会话路由与异步状态机：`ownerTextFallbackOrigin` 清 `lastText`（`972`）、`duty-shell` 原子占位 + `threadTails` abort 竞争 + 只读查代次（`973`）、`notice-router` 查 `source: hub-notice:${id}` 防重 + 统一 `consultId` 回退（`974`）、`provider` 判 `ok===false` + `?wait=` 单次超时 + `timeoutMs > 0`（`976`）、`DutyGenerationBook` 跳全部已归档 + `hub-duty` 抛错补发 `{ ok: false }`（`977`）。
- **验证**：`tests/host/company-node/duty-*.spec.ts`、`notice-router.spec.ts`、`provider.spec.ts`、`hub-duty.spec.ts`。

### B8 · 委派守卫 / 脉冲 / 工作流 / 席位（`978..984`）
- 注意 `984` 跨 4 文件（`duty-tool-guard`、`duty-tools`、`delegation-tree`、`seat.ts`）：按卡拆好各自回归断言再统一验证。
- 开工前核查既有测试：`982`（`signoffCount` 含义是发起数还是批准数）与 `984`（`delegationSeatOf` 对 `undefined` preset 的既有契约）。
- **验证**：`tests/host/delegation/*`、`tests/lib/delegation/*`。

### B9 · Client 接线 / 启动存储 / UI 状态（`988..990`）
- `error-ring.ts`、`instance-guard.ts`、`startup-store.ts`、`startup-load.ts`；核对 `990` 里顺带点名的 `board-decision-card.tsx` / `company-resources.tsx` / `picker-store.ts`——要么在本批一并修并补 spec，要么若超出最小范围则明确记录拆分说明，绝不静默漏修。
- **验证**：`tests/client/wiring/*`、`tests/client/startup/*`、`tests/client/contract/*` + 客户端重建 + `client-load.entry.ts`。

### B10 · 账本双 schema / 发布与工具解析（`996, 998`）
- **`996`** `host/ledger/presented-ledger.ts`：迁出旧 `slugs` 或保持兼容回退；否决路径不置 `dirSlugs=true`；隔离 archive 与 live 的 `dirVeto`（**必须同跑 BUG-887 与 BUG-897 既有回归，找准两者同时成立的精确设计**）。
- **`998`** `checks/gates/release-ready.ts`、`lib/accounting/board-decision.ts`、`lib/accounting/signoff.ts`、`tools/lib/dev/rotate-seats.ts`。
- **验证**：`tests/host/ledger/*`、`tests/lib/accounting/*`、`tests/tools/*`、`tests/checks/release-ready*`。

## 4. 授权、风险与预检清单

- **材料性判定（§P1-B）**：`B1`（P0 门禁与权威目录）、`B2`（安全围栏）、`B3–B4`（培养公有命令与上下文权限）、`B5–B7`（协作同步/租约/协议）与 `B8`（委派守卫）属**材料性修复**。需要用户**一次性授权全部 52 张（`BUG-947..998`）按本计划自主推进**（确认即可作为授权依据，随后配合 `/goal` 推进）。
- **需特别留心的 3 个合同核验点（开工即查既有测试，不猜）**：
  1. `BUG-966`（无基线遇墓碑）：确认既有 `hub-docs.spec.ts` 是否期望跨机 mtime 兜底；若现有测试钉死旧行为，须在卡上写明取舍并同步合同/测试。
  2. `BUG-982`（`signoffCount`）：核对 UI 展示与既有 pulse 测试是“发起次数”还是“获批次数”，若为发起次数则仅修去重与孤儿 `workflowChildren`。
  3. `BUG-996`（`BUG-887` vs `BUG-897`）：archive 路径的 `true` 审计需要同时满足“点亮 archive 自身”且“不翻回同名 live 否决”，最干净解法是按完整路径域区分 `dirVeto`（或给 archive 显式路径优先压制 `dirVeto`）。
- **终局完成判据**：
  - `_backlog/bugs/` 活跃清单清零（52 张全数归档至 `_backlog/_archive/fixed_bugs/` 为 `已修`，或经证据证伪撤回为 `已结`）；
  - 全量 `pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm verify` 全绿，且涉及客户端的 `client-load.entry.ts` / `ui-scene.entry.ts --isolated --expected` 绿；
  - `tests/BUG-COVERAGE.generated.md` 已刷新；本文件底部补齐 `§5 实跑记录`。
