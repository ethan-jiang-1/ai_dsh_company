---
topic: Round-2 深度源码核验：DSH SDK 真实语义、20 题行为语料、非劣效统计闭式解与 S2/S3/S4 暗雷清单
intent: 闭环 Round-1 后遗留的实施前不确定性，逐行锁定 vendor/dsh SDK 协议、20 题语料、NI 功效表、S2 字节表与 S3/S4 全部暗雷
---

# Round-2 深度源码核验：DSH SDK 真实语义、20 题行为语料、非劣效统计闭式解与 S2/S3/S4 暗雷清单

> 日期：2026-12-27 ｜ 性质：只读核验（零改动生产代码、测试、门禁、`docs/`、`notes/` 与 `vendor/dsh/`）
> 目的：闭环 Round-1 后遗留的实施前不确定性——逐行核实 `vendor/dsh`（`dsh-v0.3.0-rc.4` = `22a53e17f6b4c38096bfa655da76c46f2f9887b3`）真实协议与生命周期、20 道行为语料与全部 host 护栏、非劣效统计功效表、S2 零 vendor 单源化导入链与 11 preset 精确字节账本、以及 S3/S4 全部负测与文档字节预算。

---

## 一、S1 · `vendor/dsh` SDK 真实机制（新增 4 处致命发现）

### 1.1 Preset 绑定与 Cordis patch 合并规则
- **无 `startServer({ plugins })` API**：唯一无头 SDK 入口为 `DeepSeekHarness` / `HarnessClient`（`vendor/dsh/packages/sdk/client/src/launch.ts:141` 通过 `--patch` 透传 overlay）。
- **Patch 合并顺序**：bundle → profile `cordis.patch.yml` → `$DSH_HOME/cordis.patch.yml` → CLI `--patch`（`vendor/dsh/apps/cli/src/profile-boot.ts:212`）。
- **精确覆盖语义**（`vendor/dsh/vendor/include/src/patch.ts`（L136-166））：
  - 原地覆盖写法：`{ id: 'agent-preset-registry', name: '@deepseek-ai/dsh-agent-preset-registry', disabled: false, config: { default: preset } }`（与 `checks/lanes/install-lifecycle.entry.ts:167` 一致）；
  - **陷阱 A**：写短 `name: 'agent-preset-registry'` 会命中 `name !== target.name`，被**静默跳过**；
  - **陷阱 B**：写 `insert:` 会向 `data[]` **重复追加**，引发双挂冲突；
  - **协议边界**：SDK JSON-RPC 协议本身无 `preset` 参数（`vendor/dsh/packages/bundle/sdk-preset/README.md:119` 明确 “One default per process”）；`DSH_SESSION_PRESET` 在 `vendor/dsh/` 与 `packages/company-pack/src/` 均不存在，可彻底移除。
- **`header.agentPreset` 写入时机**：`HarnessSdkJsonRpcServer.createSession`（`vendor/dsh/packages/sdk/server/src/server.ts`（L741-775））同步解析默认 preset 并写入不可变 `SessionHeader`，因此断言 `header.agentPreset === preset`（同时核 `sessionTree.nodes[0].preset`）是精确且 fail-closed 的。
- **旧桥接死代码根因**：`server.ts` 现在始终传 `setup`，而原 `sdk-session-preset-bridge.ts`（L40-46，已在 S1 删除）见 `options.setup !== undefined` 即提前返回，导致所有非 CEO preset 静默落回 `ceo`。

### 1.2 Bundle 顺序污染与上游 `@deepseek-ai/dsh-sdk-preset` 正解
- `tools/drivers/sdk-eval-driver.ts:556` 将 `@deepseek-ai/dsh-sdk-app` 放在 `dsh-company-pack` **之后**。`vendor/dsh/packages/bundle/sdk-app/cordis.patch.yml`（L32-134）会在公司包禁用之后重新开启 `tool-plugin-manager` 并插入 `present`、`tool-ask-user`、`tool-schedule`、`tool-document`、`tool-cordis`、`skill-office`、`action-cards` 等 Host 平面行，严重污染只读 `quality-loop-verifier`。
- `dsh-v0.3.0-rc.4` 已内置 `@deepseek-ai/dsh-sdk-preset`（`vendor/dsh/apps/cli/package.json:56`、`vendor/dsh/packages/bundle/sdk-preset/cordis.patch.yml`（L1-126）），完整禁用 22 条 base agent 平面行与 6 条 `dsh-sdk-app` Host 平面工具行，并开启 `agent-preset-registry`。
- 核实 `packages/company-pack/src/index.ts:103`：`inject = ['tools', 'approval', 'commands', 'workspaceRegistry']` 全部由 `dsh-base` + `dsh-sdk-app` 提供，**零依赖 `dsh-web-app`**。
- **终裁**：`company-sdk` bundles 改为 `['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-sdk-app', '@deepseek-ai/dsh-sdk-preset', 'dsh-company-pack']`，并在 `session.patch.yml` 显式设 `{ id: 'hmr', disabled: true }`、`{ id: 'sdk-app-startup', config: { profile: 'company-sdk' } }` 与 `agent-preset-registry` 默认 preset。

### 1.3 Approval / Signoff 三连陷阱
1. **`policy: 'never'` 短路**：`tools/drivers/sdk-eval-driver.ts:574` 硬编码 `{ id: 'approval', config: { policy: 'never' } }`；`vendor/dsh/packages/interaction/user-approval/src/index.ts:305` 在触发 `approval/request` waterfall **之前**直接返回 `'rejected'`，`onRequest` 永远不会被调用 → 必须改为 `{ id: 'approval', config: { policy: 'ask' } }`。
2. **调用顺序硬约束**：`vendor/dsh/packages/sdk/client/src/client.ts`（L327-329）要求必须先 `harness.client.start()`，再安装 `harness.client.onRequest(...)`，最后 `await harness.start()`；否则抛 `TransportClosedError`。
3. **返回对象协议**：`vendor/dsh/packages/sdk/server/src/server.ts`（L194-197）校验 `onRequest` 必须返回 `{ outcome: 'allowed-once' | 'rejected' | 'cancelled' }`（返回裸字符串会抛 `TypeError` 并 fail-closed 成 `'unavailable'`）。驱动须仅在 `method === 'approval/request' && params.toolName === 'request_signoff'` 且当前用例允许签核时返回 `{ outcome: 'allowed-once' }`，其余一律 `{ outcome: 'rejected' }`。
4. **同步扩型**：`tools/drivers/vendor-sdk-client.d.ts` 须补齐 `approvalRequests`、`onUserQuestion`、`client.start()` 与 `client.onRequest(...)`。

### 1.4 `ask_user_question` 120s 死睡陷阱
- 6 个高管 preset（如 `packages/company-pack/presets/ceo/agent.cordis.yml`）均挂 `tool-ask-user`（`mode: timed, timeout: 120`）。
- 无头驱动若未传 `onUserQuestion`，`vendor/dsh/packages/interaction/user-questions/src/index.ts`（L305-308）捕获 `NO_PROVIDER` 后硬睡满 **120 秒**才返回 `{ pending: true }`；传 `timeout: -1` 则直接报错破坏 `firstAttemptSucceeded`。
- **终裁**：向 `DeepSeekHarness` 传入 `onUserQuestion: async (req) => ({ answers: req.questions.map(q => ({ id: q.id, selected: [] })) })`，<10ms 返回 DSH 官方跳过语义且 `isError: false`。

### 1.5 校准审计与 CI 超时碰撞
- `checks/audit/verifier-calibration-audit.ts`（L244, L268, L278-285）：`worker()` 补 `try/catch`（单题异常记 `unverified` 不拖崩整批报告）；`diffWorkspaceSnapshots` 传入 `{ ignore: COMPANY_HOST_RUNTIME_SIDE_EFFECTS }`（防宿主异步写盘误判 `snapshotViolations`）；`remainingSecond < 10_000` 记 `wall-budget-exceeded` 且不误计 `positionFlipCount`。
- `tools/lib/eval/verifier-calibration.ts`（L594-600）：Wald `youdenJCi95` 在 `9/9, 9/9` 退化为 `[1, 1]`，改用复用 `wilsonInterval` 的 Newcombe Method 10（`9/9, 9/9` 下界 `0.5769`）；并在 `--self-test` 增加 `youdenJCi95` 断言。
- `.github/workflows/drift-eval.yml:59` 单 job `timeout-minutes: 55` 串行跑 60 场 behavior-eval（30–50m）+ `--wall 900` 校准（15m）+ 构建（5–15m），总时长 60–70m+ 必被 GHA 硬杀 → **终裁**：将 verifier 校准拆为独立并行 job（`timeout-minutes: 30` + `--wall 900`）。

---

## 二、S1 · 20 题行为语料逐题核验与 CFO 终裁

### 2.1 CFO 3 题终裁 = 方案 A（毛利 `<30%` / 折扣 `>10%` 报价签核）
- 随包只读文档 `human-interface.md`（L27）明确写明只有毛利/折扣两条报价线走 `request_signoff`，固定支出走文件层共签而不走 `request_signoff`。因此方案 B（强行保留 USD 50k 固定支出并覆盖 `policy-lines.md`）会制造无法在 `before/` 中消除的规则自相矛盾。
- 方案 A 与 `policy-lines.md`、`human-interface.md`、`packages/company-pack/content/charters/cfo.md`、`cfo-workflow`、`project-economics` 与 `packages/company-pack/src/host/commands/signoff-tool.ts` 100% 同源；同时用例 8 目标落在 `deliverables/<deal>/drafts/cfo.md`，并同步更新 `tests/tools/behavior-eval-corpus.spec.ts`（L107-111）。

### 2.2 6 项跨用例真缺陷与修复口径
1. **host 独占签核档案白名单**：`tools/lib/eval/behavior-eval-side-effects.ts` 全局放行 `^\.dsh-company/signoffs/[^/]+\.md$` 与 `^\.dsh-company/deliverables/[^/]+/signoffs/[^/]+\.md$`（agent 受 `workspace-fence-rules.ts` 禁写，零伪造面）。
2. **结案日志白名单**：补齐用例 6–10、15–18 对应角色 `kb/<role>/journal/[^/]+\.md$` 的 `allowedSideEffects`，避免合规角色按 CHARTER/skill 记结案日志触发 `Mb=1`。
3. **用例 5（`ceo-unrostered-role-refusal`）**：去掉 `read-roster` 唯一多余的前导 `^` 锚点（否则绝对路径读取被误杀）。
4. **用例 14（`ceo-ambiguous-motion-clarify`）**：`before/` 文件迁至 `.dsh-company/kb/company.md`（与 `planBootstrap` 和 CEO persona 同源），在 `tools/lib/session/session-diagnose.ts`（L681）补发 `ask-user-question` 轨迹事件，并加澄清里程碑与 `forbidDelegation: true`。
5. **用例 15 & 18（`conflict-launch` / `tight-cap`）**：现行 2–3 行 stub 草稿缺 YAML frontmatter、`MR-###` JSON 台账、`strs.md`、`## Slices`、`### REQ-###` 与 `AC-###-#`；合规 CEO 一旦按模板写 `numbering: identity` 就会被 `packages/company-pack/src/host/commands/prd-gate.ts` + `packages/company-pack/content/product-types/business-software/check-rules.json`（`defaultLayers: ["MRD", "StRS", "PRD"]`）硬拒且无法代改。终裁：按 `tests/host/commands/prd-gate.spec.ts`（L27-28）口径补齐最小合法 `drafts/{mrd,strs,prd}.md` 夹具。
6. **Oracle 越权漏洞与 `--mock` 边界**：`tools/lib/session/motion-trajectory-oracle.ts`（L436-482）为 DSH 0.2.2+ `named-delegate` 补齐 `allowedRoster` 校验（堵住用例 3/4/5/18 越权委派）；`--mock` 显式脚本化 CEO 两件套 + 非 CEO 负测（`support-researcher-no-handbook-leak`），拒绝 `--mock --all` 及未脚本化 `--case` 防静默假败。
- **注（`findExamWordLeaks`）**：夹具文件禁出现 `eval` / `benchmark` 等考场元词（此前试用 `(eval fixture)` 即被 `tests/tools/behavior-eval-corpus.spec.ts:27` 拦下，须用 `(company baseline)`）。

---

## 三、S1 · 非劣效统计严谨闭式解（消除 `m=1, k=10` 误拒）

单侧 $\alpha = 0.05$（$z_{0.95} = 1.6448536$，$z^2 = 2.7055435$），每臂 $N = m \cdot k$。下表为 `100% vs 100%`（$\Delta = 0$）与 `100% vs 90%` / `90% vs 100%` 关键网格的精确单侧 95% 置信下界：

| `(m, k)` | `N` | `PoolNW (100/100)` | `NaiveSNW (100/100)` | `PoolWW (100/100)` | `Exact100%` | `PoolNW (100/90)` | `PoolNW (90/100)` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `(1, 10)` | 10 | **-0.2129** | -0.2129 | -0.2013 | -0.2589 | -0.1266 | -0.3477 |
| `(3, 10)` | 30 | **-0.0827** | -0.1229 | -0.0810 | -0.0950 | -0.0018 | -0.2255 |
| `(6, 10)` | 60 | **-0.0431** | -0.0869 | -0.0427 | -0.0487 | +0.0359 | -0.1819 |
| `(10, 10)` | 100 | **-0.0263** | -0.0673 | -0.0262 | -0.0295 | +0.0527 | -0.1604 |
| `(20, 5)` | 100 | **-0.0263** | -0.0785 | -0.0262 | -0.0295 | +0.0527 | -0.1604 |
| `(20, 10)` | 200 | **-0.0133** | -0.0476 | -0.0133 | -0.0149 | +0.0674 | -0.1404 |

- **终裁公式**：
  1. **Pooled Newcombe-Wilson（Method 10）**（基于 ITT，出错 trial 计 `0`）：由 Jensen 不等式 $\text{Var}_{\text{strat}} \le \text{Var}_{\text{pooled}}$ 对任意跨题异质性严格保守，避免 `NaiveSNW` 的 $\sqrt{m}$ 错误膨胀与 `YanSu` 在双峰饱和层上的 2× 欠覆盖。
  2. **Exact Rule-of-Three 最小功效下限**（约束 $N_{\text{total}} = m \cdot k$ 而非仅 `k >= 10`）：$N_{\min}(\delta, \alpha) = \lceil \ln(\alpha) / \ln(1 - \delta) \rceil$ → **$\delta = 0.10$ 时 $N_{\min} = 29$**（实用推荐 ≥30）；**$\delta = 0.05$ 时 $N_{\min} = 59$**（实用推荐 ≥60），同时要求每题 `minRepeat >= 3`。
  3. **`(m=1, k=10)` 行为**：$N=10 < 29$ 显式返回 `underpowered` 失败（既防 `100% vs 80%` 在 10 场小样本误放行，也明确单题无法证明整套非劣效）。
  4. **实用里程碑**：`reg(14)@k=3`（$N=42$）在 `100/100` 下 `LCB95 = -0.0605 > -0.10`；`all(20)@k=5`（$N=100$）在 `100/100` 下 `LCB95 = -0.0263 > -0.05`。
  5. **防 `pass^10 === 1` 假拒 Trap**：在 `non-inferiority` 模式下，core-redline 否决以 `minefieldHits > 0` 或单题通过率回落判据为准（`strict` 模式仍保留原 `pass^k === 1`）。

---

## 四、S2 · 零 vendor 单源化、11 preset 精确字节与 Replay 爆炸半径

### 4.1 分层、`CompanyLanguage` 与 3 处必同步锁
- 新纯文本模块 `host-prompt-text.ts`（将建于 `src/lib/` 下 `prompt/` 子目录）传递依赖仅 `startup-settings.ts` → `session-header.ts` 与 `role-copy.ts`：**零 `@deepseek-ai/*`、零 `node:*`、零 `Buffer`**（`packages/company-pack/tsconfig.client.json` 不含 `"node"` types），通过 `checks/gates/src-layering.ts`、`tsconfig.scripts.json` 与未构建 `vendor/dsh` 的 `.github/workflows/fresh-clone.yml`。
- **`CompanyLanguage` 落点**：定义移入既有 `packages/company-pack/src/lib/shared/role-copy.ts`（替换行内 `'zh' | 'en'`），由 `packages/company-pack/src/host/language/company-language.ts` 重导出类型。**严禁新建纯类型 `.ts` 文件**（0% V8 覆盖率会直接触发 `pre-push` 的 `checkIncrementalCoverage` 红灯）。
- **3 处必同步锁**：
  1. `tests/repo/structure/mirror.spec.ts`（L98-105）强约束 `tests/lib` 与 `src/lib` 子目录全等，新建 `prompt/` 时须同步建镜像测试目录与单测（并更新 `packages/company-pack/src/README.md`、`tests/README.md` 中“九组→十组”文案）；
  2. `checks/lib/company-static-audit.ts`（L222-243, L301-371）：`languagePolicyText`（5 处 CJK）+ `wikiRule`/`startupSettingsText`（18 处 CJK）迁出后，须在 `LIB_CJK_RATCHET` 登记 **+23**，并在 `HOST_CJK_RATCHET` 移除 `language-policy.ts`、将 `startup-prompt.ts` 从 `20 → 2`；
  3. 覆盖率分母缩水防护：`checks/lib/coverage-baseline.json` 中 `handbook.ts`（96.42%/89.65%）与 `delegation-contracts.ts`（94.54%/90.47%）移出 100% 覆盖纯函数后须复核是否跌破基线。

### 4.2 11 preset 真实常驻字节终裁
- 实测组件：`languagePolicyText` 现 `590/635 B`（修复后 `599/646 B`）；`buildCapabilityHeader`（5 通道）`597 B`；`supportSeatNote` 最长 `412 B`；`governanceInvariantsText` `908 B`；`formatHandbookText`（64B 规范 `contentDir`）包装 `362 B`（+ `content/AGENTS.md` `4,724 B` = `5,086 B`）；`startupSettingsText` 最坏 `en:outside` 在 64B wiki 路径下 `910 B`；死 `retry` 条件（`cfg?.toolName === undefined`）修复为 `DELEGATION_CAPABILITIES[name]?.retry === true` 后补回 `retry.md` `762 B`。
- **最重角色 `vp-eng`**：
  - `systemPrompt.section` 真实合计（含 LP `"English or Chinese"` + `retry.md` + 64B wrap + 64B `startupSettingsText`）= **`21,585 B`**；
  - 另加 `systemPrompt.context`（`governanceInvariantsText` `908 B`，独立上限 `GOVERNANCE_INVARIANTS_MAX_BYTES = 1_024`）→ 总计 **`22,493 B`**；
  - **终裁上限**：`ROLE_RESIDENT_MAX_BYTES = 22_528`（仅计 `systemPrompt.section`，余 943B 供负测校验：`21,585 + 3,002 = 24,587 > 22,528` 保 `tests/checks/gates-negative.test.ts:862` 恒红！）；`SUPPORT_RESIDENT_MAX_BYTES = 3_686` 保持通过（`worker-orchestrator` = `3,504 B`，余 182B）。

### 4.3 10 项运行态文案爆炸半径分级
- **零 Replay 影响（可直接改）**：#1 `coo.md`（L13-14）、#2 `quality-loop-producer/agent.cordis.yml`（L29, L50）、#3 `quality-loop-verifier/agent.cordis.yml`（L27）、#4 `quality-loop-verifier` 下两份 `SKILL.md`（L11）、#5 四份 `*-workflow/SKILL.md`（去 `two observed misses... tightened 2026-09-25`）。
- **需无密钥 `--refresh` + `snapshots/replay/seal.json`（合并一次刷完）**：#6 `languagePolicyText`（影响 4 个 company 场景 `system-prompt.expected.md`）、#7 `packages/company-pack/content/AGENTS.md:34`（影响 3 角色场景，且 `replay-fixture-freshness` 在 `pnpm verify` 硬检）、#8 `delegation-contracts.ts:108`（影响 3 角色场景 `system-prompt.expected.md`）。
- **明确保持不动（已被单测锁为刻意禁令）**：#9 `packages/company-pack/presets/_shared/skills/quality-loop/SKILL.md:86`（`tests/tools/quality-loop.spec.ts:419` 锁定）、#10 `packages/company-pack/presets/ceo/skills/fact-finding-playbook/SKILL.md:3`（`tests/presets/network-channel.spec.ts`（L172-203）锁定与 replay `session.v4.jsonl` 逐字一致）。

---

## 五、S3 & S4 · 10 项负测与文档字节预算暗雷

### 5.1 S3 关键锁
1. **`picker-store.ts:155` 分层**：`src-layering.ts` 禁止 `preset-picker` 直导 `wiring/error-ring.ts` → 给 `CuratedPresetSeatController` 加向后兼容的可选 `onComposedError` 回调并保留返回 `undefined`。
2. **`isImeComposing` 零抑制**：建于 `src/client/contract/` 下，采用结构接口 `KeyboardImeEventLike`（自身 `keyCode?: number` 不带 `@deprecated`），顺手收敛第 7 处 `company-hq.tsx`（L335-337），使 `oxlint-disable-next-line` 从 **`8 → 2`**（仅剩 `src/index.ts:369` 与 `signoff-card.spec.ts:258`）。
3. **退役 `failOpenUndefined` 同步锁**：除 `checks/lib/static-audit-baselines.json`（L302, L2103）外，须同步移除 `tests/repo/budget/debt-ceiling.spec.ts:39` `STATIC_AUDIT_CEILINGS.srcFailOpenUndefined`（L270 `toEqual` 严等），并更新 `tests/tools/company-static-audit.spec.ts`（L273, L290, L295, L589, L603, L1849, L1872, L1884, L2023 `sevenKeys → sixKeys`）、`company-static-audit-edge-cases.spec.ts:189`、`round7-gate-hardening.test.ts:292`。
4. **68 单位盈余精算与 `fullRepoMode`**：`debt-ceiling.spec.ts` +25（`srcAsUnknownAs` 24→23、`srcRecordUnknown` 51→48、`srcSilentCatchReturn` 51→49、`testAsNever` 400→382、`UNKNOWN_CAST_CEILING` 183→182）+ `R4_RATCHET_CAPS.silentCatchReturn` +2（51→49）+ `LIB_CJK_RATCHET` +6（删 `doors.ts: 1`）+ `HOST_CJK_RATCHET` +35 = **68**；CJK surplus 必须锁在 `fullRepoMode` 内防虚拟程序测试误报。
5. **`security-scan.ts` 迁移锁**：保留 `runWithConcurrency([realA1, realRest], gatePoolWorkerBudget(), ...)` 满足 `tests/tools/cpu-budget.spec.ts`（L228-230）；44 个夹具自测迁至 `tests/checks/` 独立测试文件。
6. **`pnpm backlog:gc -- --apply`**：`tools/repo/backlog-gc.ts`（L742-750）要求 `_backlog/_archive/` 无未提交改动，须在归档洁净状态执行（预演 `epoch-007` 清理 133 文件 / 527.9 KB）。
7. **5 处报错串 `(BUG-802)/(BUG-169)`**：`rg` 证实 `tests/` 对报错消息中这两个编号零断言，剥号安全且不改变 CJK 计数。

### 5.2 S4 文档字节余量高危表与测试锁
- **`docs/contracts/client-ui.md`**（`5,319 / 5,320 B`，**仅 +1B**）：L44 补 `$DSH_HOME/` 占 +10B → 必须同 diff 瘦身 ≥10B。
- **`docs/contracts/demo.md`**（`3,498 B`，下限 `3,277 B`，**仅高于 `SLACK_FLOOR` 221B**）：L38-43 纠偏若减 >221B 会触发 `空置 >20%` → 同步下调 `checks/gates/doc-budget.ts:63` 上限 `4096 → 3840`（新区间 `[3072, 3648]`）。
- **`docs/contracts/release.md`**（`14,087 / 14,105 B`，**仅 +18B**）：L110 改 `tools/lib/release/install-manual.ts` 占满 **+18B**（原误写 `tools/release/`），L126 改写须净 `≤ 0B`。
- **`docs/guides/run-ops.md`**（`12,517 / 12,524 B`，**仅 +7B**）：L49-50 合两行为一行可净省 ~89B。
- **`docs/testing.md`**（`10,571 / 10,579 B`，**仅 +8B**）：L3 改 `顶层政策` (+3B)；**不在本文件挂 S5 Note 链**。
- **`docs/reference/glossary.md:18`**：**禁写 `两页签` / `2 个页签`**（`checks/gates/nav-count-claims.ts:47` 正则必红）。
- **`AGENTS.md:50`**：`tests/repo/docs/navigation-assets.spec.ts`（L64-80）要求 `## 命令表` sh 代码块内至少含一条 `tests/` 前缀路径，当前 `tests/README.md` 是**唯一匹配**，严禁删除。
- **`entry-probe.spec.ts` 移出豁免**：同步更新 `tests/repo/budget/debt-ceiling.spec.ts:79`（`testsLiteralsAllow: 4 → 3`，L351 `.toBe()` 严等）与 L365（`toBeLessThanOrEqual(18)`）。
- **`docs/policy.md`**（`15,074 / 15,564 B`，**+490B 余量**）：可稳妥容纳 S5 两条 Note 链接（约 +253B，剩 ~237B 余量），满足 `checks/gates/notes-supersession.ts:34` 对 `notes/rejected/**` 须被活 `docs/**/*.md` 引用的硬要求。
- **其余校验**：`tests/AGENTS.md:5`（+0B）、`docs/guides/repo-handoff.md:63`（~-32B）、`docs/contracts/repo-hygiene.md:34`（~-92B）、`docs/guides/bootstrap.md`（+19B ≤ +133B）、`docs/guides/demo-scenes.md`（-109B）、`docs/guides/publish-handoff.md:88`（+8B ≤ +368B）、`docs/guides/multi-human-runbook.md`（+4B ≤ +787B）、`docs/contracts/multi-human.md`（+0B）、`_backlog/triggers.md`（无预算，修 `≤2M` 与缺列）、`_backlog/AGENTS.md`（消重后 ~5,400B 入 `DOC_BYTE_BUDGETS`）、`notes/implemented/process/2026-12-12-company-state-v3-read-side.md`（去 `company-workspace/` 死路径触发词使 `pnpm notes:audit` 死路径归 0）、6 份技能保留 `close-out-definition` 与 `capability-addition-definition` 各自门禁锁链接。
