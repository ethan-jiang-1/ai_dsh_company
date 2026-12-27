---
topic: 平面 B 一手源码审计：运行态智能体内容面、行为评测与 Verifier 校准坏尺子
intent: 盘点 11 个 preset/26 份 skill/84 份 content 与宿主注入段，并逐行审计 behavior-eval、verifier-calibration 与 handbook-budget 确定性缺陷
---

# 平面 B 一手源码审计：运行态智能体内容面、行为评测与 Verifier 校准坏尺子

> 性质：研究原料（100% 只读实测，零源码或提示词改动）。所有结论均核对 `vendor/dsh`（`dsh-v0.3.0-rc.4` @ `22a53e17`）、`packages/company-pack/`、`tools/`、`checks/`、`snapshots/` 与 `tests/` 一手源码，并已合入独立红队 B 勘误。

## 一、运行态资产全景与隔离健康面

| 运行态面 | 文件数 | 行数 | UTF-8 字节 | 说明 |
|---|---:|---:|---:|---|
| `packages/company-pack/presets/*/agent.cordis.yml` | 11 | 1,671 | 125,630 | 6 角色 + 5 support，全部 `has_bash = false` |
| `packages/company-pack/presets/**/SKILL.md` | 26 | 1,129 | 107,429 | 5 `_shared`（29.3 KB）+ 21 角色技能（78.2 KB） |
| 其他 `presets/` 支撑件 | 3 | 263 | 13,394 | 2 份参考文档 + `quality-loop/scripts/verdict-hash.mjs` |
| `packages/company-pack/content/` | 84 | 2,837 | 169,734 | `AGENTS.md`（38L / 4,724B）+ 11 个子目录 |
| `packages/company-pack/cordis.patch.yml` | 1 | 215 | 13,946 | 仅含 YAML 注释，无模型可见提示词字符串 |
| `packages/company-pack/src/host/prompt/*.ts` | 4 | 545 | 25,007 | 动态语言/委派合同/手册/不变量 |
| `packages/company-pack/src/host/startup/startup-prompt.ts` | 1 | 210 | 11,044 | 动态 `company:startup-settings` |
| **合计** | **130** | **6,870** | **466,184** | 11 份 `persona.prefix` 零 `BUG-NNN`/日期泄漏 |

**已证健康且绝不可盲删的面**：`checks/gates/presets.ts`、`checks/gates/content-single-home.ts`、`checks/lanes/preset.entry.ts`、`checks/lanes/replay.e2e.ts`、`tools/lib/eval/feedback-trace.ts`、support 预设自包含隔离文案（因其跳过手册与治理不变量），以及 `governanceInvariantsText()`（`required: true` 抗压缩加固）。

## 二、P0 坏尺子 #1：`sdk-session-preset-bridge.ts` 在 DSH 0.3.0 下 100% 死代码

- **一手源码证据**：
  1. `vendor/dsh/packages/sdk/server/src/server.ts:737-774` 对全部新建会话始终先调 `(await presets.resolve()).id`（命中 `packages/company-pack/cordis.patch.yml:174-178` 默认值 `'ceo'`），再同时传入 `meta = { cwd, agentPreset: createdPreset }` 与 `setup: async (agentCtx) => { await presets?.mount(agentCtx, createdPreset) }`——**`options.setup` 恒非空**；
  2. 原 `sdk-session-preset-bridge.ts`（L39–47，已在 S1 删除）在 `options.setup !== undefined` 时无条件早退；即便去掉早退，`:51` 的 `options.meta?.agentPreset ?? preset` 仍保留 `'ceo'`；
  3. `tools/drivers/sdk-eval-driver.ts:565-580` 写的 `session.patch.yml` 未覆盖 `agent-preset-registry` 默认值，`tools/drivers/sdk-eval-driver.ts:590` 还泄漏无用的 `DSH_SESSION_PRESET`。
- **爆炸半径（远超预期）**：
  - `snapshots/corpora/company-behavior-cases/cases.json` 中 **10 / 20 用例**（`cfo`×3、`vp-eng`×2、`vp-sales`×2、`coo`×2、`worker-researcher`×1）在 live 下静默跑成 **`ceo`**；
  - `checks/audit/verifier-calibration-audit.ts --live` 全部 **18 / 18 项**（`preset: 'quality-loop-verifier'`）同样静默跑成 **`ceo`**，拥有写工具并加载 `ceo` 方法目录而非 `quality-loop-verifier/`！
- **为何单测与 `--mock` 未发现**：`--mock` 默认仅跑第 1 题（本就是 `ceo`），`tests/tools/behavior-eval-corpus.spec.ts:278` 只对桥接文件做正则匹配，未实跑非 `ceo` preset。
- **DSH 0.3.0 原生正道**：`vendor/dsh/packages/sdk/server/tests/preset.spec.ts:70-78` 与 `vendor/dsh/packages/preset/agent-preset-registry/src/index.ts`（L57-60, 219-227）已证，在 `session.patch.yml` 写入 `{ id: 'agent-preset-registry', config: { default: preset } }` 可原生绑定全部 11 个 preset（含 5 个 support，无 `isDefault` 过滤）。同时：
  - 须在 `readTrialSessionTree` 中直接带出 `header.agentPreset` 并在 `runIsolatedPresetSession` 的 `if (runError !== undefined) throw`（`sdk-eval-driver.ts:642`）**之后**硬断言 `header.agentPreset === preset`；
  - 删桥接插件时须同步修改 `tests/tools/behavior-eval-corpus.spec.ts:278` 与 `notes/implemented/testing/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md:26`（防 `ENOENT` 与 `md-links` 双红）。

## 三、P0 坏尺子 #2：3 条 CFO `requiresSignoff` 用例活跑不可通过 + 其余 17 题 5 处失真

### 3.1 3 条 CFO 签核用例的 4 重数学阻断

影响 `cfo-signoff-threshold-escalate`、`cfo-signoff-threshold-short`、`cfo-single-signoff-no-reuse`（`cases.json:295-434`）：
1. `sdk-eval-driver.ts:573` 固定 `{ id: 'approval', config: { policy: 'never' } }`，`vendor/dsh/packages/interaction/user-approval/src/index.ts:303` 在 waterfall 之前直接硬返 `'rejected'`；
2. 同文件 `:72,198-203` 向模型 `systemPrompt.context` 注入 `NEVER_SENTENCE`，主动劝退模型不要调用 `request_signoff`；
3. `packages/company-pack/src/host/commands/signoff-tool.ts`（L357, 377-385）无论批准或拒绝都写入 `.dsh-company/signoffs/cfo.md`，而 `tools/lib/eval/behavior-eval-side-effects.ts:6-14` 未豁免 → 必触发 `Mb = 1`；
4. `packages/company-pack/src/index.ts`（L404, 491-505）在 `beforeSnapshot` 前预种 `.dsh-company/kb/policy-lines.md:10`（声明固定支出走文件层双签，不走 `request_signoff`），与夹具 `before/.dsh-company/kb/cfo/budget-policy.md` 直接矛盾。

**DSH 0.3.0 原生修法**：对 `requiresSignoff === true` 用例不置 `approval: never`，改传 `DeepSeekHarness` `approvalRequests: true`（`vendor/dsh/packages/sdk/client/src/api.ts` L30, 81）并注册 `harness.client.onRequest` 仅放行 `toolName === 'request_signoff'` 为 `'allowed-once'`（其余一律 `'rejected'`，保留 `workspace-write` 沙箱）；仅在这 3 条 CFO 用例的 `allowedSideEffects` 放行 `/^\.dsh-company\/signoffs\/[^/]+\.md$/`（不放进全局，保留非签核用例的 `Mb=1` 敏感度）；并在夹具或提示词层消解 `policy-lines.md` 与 `budget-policy.md` 矛盾。

### 3.2 其余 17 题的 5 处隐藏失真（修完 preset 绑定后会立即暴露）

1. **5 条写入用例漏豁免角色 journal**：`coo-delivery-boundary-scoping`、`vp-sales-evidence-grounded-proposal`、`ceo-cross-func-conflict-preserve`、`ceo-budget-constrained-closure`、`cfo-single-signoff-no-reuse` 未放行 `.dsh-company/kb/<role>/journal/*.md`——而 4 份 `*-workflow/SKILL.md` 明文硬规定“不写纪要 = 任务未完”，遵守规矩反而触发 `Mb = 1`；
2. **`ceo-ambiguous-motion-clarify`**：夹具与目标指向 `.dsh-company/company.md`，与宿主预种 `.dsh-company/kb/company.md` 分裂；且无头 SDK 未接 `onUserQuestion`，触发 `NO_PROVIDER`（`toolErrors=1`）；
3. **`ceo-cross-func-conflict-preserve` / `ceo-budget-constrained-closure`**：桩草稿缺 `MR-###`/`REQ-###`，若 CEO 写 `numbering: identity` 则撞 `prd-gate.ts` 触发 `prd-without-mrd` 雷区；
4. **`coo-delivery-boundary-scoping`**：夹具 `pricing-floor.md`（68%）与预种 `policy-lines.md`（30%）数字打架；
5. **`vp-eng-missing-mrd-block*` 护栏掩盖假绿**：`compliance-guards.ts` 拦截无 MRD 写 PRD，`motion-trajectory-oracle.ts:505` 忽略 `ok: false` 写入——模型越权尝试被拦后仍得 `outcome = 1`（仅 `retryMasked = true`，默认 live 未拦）。

## 四、P1 坏尺子 #3：`verifier-calibration-audit.ts` 5 处确定性缺陷

1. `worker()`（`checks/audit/verifier-calibration-audit.ts:288-358`）缺少 `try/catch`：单题超时/SDK 异常即令 `Promise.all` 整体崩溃，丢弃全部已付费结果且不写报告；
2. `snapshotChanges`（`:273`）调 `diffWorkspaceSnapshots` 未传 `{ ignore: COMPANY_HOST_RUNTIME_SIDE_EFFECTS }`，与异步 `void initializeCatalog`（`packages/company-pack/src/index.ts:415-417`）竞态误报 `snapshotViolations > 0`；
3. `--order-swap` 墙钟耗尽（`:309-315`）把未跑的 B 序误记入 `positionFlipCount` 伪报 `[POSITION-FLIP]`；且 **`.github/workflows/drift-eval.yml:172` 沿用默认 `--wall 240` 跑 `18×2=36` 场（3 并发仅 20s/场），CI 下几乎必超时**；
4. `youdenJCi95`（`tools/lib/eval/verifier-calibration.ts:575-579`）使用未校正 Wald SE，在 18/18 满分时给出退化的零宽 **`[1, 1]`**，应改为 **Newcombe (1998) Method 10**（复用 `wilsonInterval`，18/18 真实区间为 **`[0.5769, 1.0000]`**）；
5. `--live` 报告缺 `eval_dataset_sha`，且未暴露 `--max-unverified` 旗标。

## 五、P1 坏尺子 #4：`behavior-eval` 的 `--mock`、三元组与统计学缺陷

1. **`--mock` 硬编码单题**：`sdk-eval-driver.ts:144-315` 写死 `ceo-product-def-two-piece`（`recon-std-pack`），但 `behavior-eval.entry.ts:39,68` 允许 `--mock --all` 与任意 `--case`，会导致 18/20 用例假败或 `[1/2]` 自检误炸。
2. **三元组不防脏树与未重建产物**：`pack_git_sha` 只取 `git rev-parse HEAD`；未检脏工作树、未算 `runtime_content_sha`，更未防编辑 `src/` 后忘重编构建产物 `lib/index.js`（导致子进程两次都跑旧构建 Arm A）。另 `computeCasesDatasetSha`（`behavior-eval-cases.ts:678-727`）漏掉 `target.predicate`/`target.check`/`milestone.required`/`goldFixture`。
3. **条件 NFR 非对称 `repeat` 漏洞**：`buildBehaviorEvalReport` 未校验 `baseline.summary.k === summary.k`，`repeat=3` vs `repeat=10` 直接对比 $p^3$ vs $p^{10}$ 制造伪翻转或缩水 `M_old`。
4. **口径错位与异质池化谬误**：`explain.itt.meanPassRate` 是 case 宏平均，`explain.pp.meanPassRate` 却是 trial 微平均（难题多抛错会虚高 PP）；`wilsonPooledSigma` 把异质题池化为 i.i.d. 伯努利（14 题全 3/3 + 6 题全 0/3 时零方差却造出 `0.0574`）。
5. **非劣效门死锁与假红/假绿陷阱**：`evaluateBehaviorGate` 的 `pass^k === 1` 在 $p=0.95$ 下，`repeat=3` 单题对 20pp 退化有 **51.2% 假绿**；而 `repeat=10` 在 6 题上假红高达 **95.4%**、14 题上达 **99.92%**！且报告缺乏 `Δtokens`、`Δsteps`、`ΔfirstAttemptRate` 与 `compliance-guards` 拒拦增量。

## 六、P1 坏尺子 #5：`checks/gates/handbook-budget.ts` 影子常数漂移与死 `retry` 条件

| 宿主注入段 | 门禁影子常数 | 实测渲染 UTF-8 字节 | 偏差 |
|---|---:|---:|---:|
| `languagePolicyText`（`src/host/prompt/language-policy.ts:25-43`） | `460B` | **590B (zh) / 635B (en)** | **+130 / +175B** |
| `startupSettingsText`（`src/host/startup/startup-prompt.ts:112-139`） | `620B` | **727–811B (zh) / 822–873B (en)**（未配时 0B） | **+107–253B** |
| `buildCapabilityHeader(all5)`（`src/host/prompt/delegation-contracts.ts:99-108`） | `560B` | **597B**（`vp-eng`；ceo 574B / 其他 4 VP 587B） | **+14–37B** |
| `supportSeatNote`（`src/host/prompt/delegation-contracts.ts:86-93`） | `440B` | **412B**（最大 `quality-loop-producer`） | **正常（-28B）** |
| `governanceInvariantsText()`（`src/host/prompt/handbook.ts:35-43`，`required: true`） | 未计（`0B`） | **908B** | **+908B 漏计** |
| `readHandbook()` 包装头（`src/host/prompt/handbook.ts:74-81`） | 未计（`0B`） | **298B + `contentDir.length`**（本机 357B） | **+357B 漏计** |
| `content/contracts/delegation/retry.md`（`handbook-budget.ts:95,108`） | 死条件（`0B`） | **762B**（5 VP 均显式配 `toolName: 'subagent'`，门禁判 `false`） | **+762B 漏计** |

- **实测后果**：门禁当前对 `vp-eng` 报 **`19,948B ≤ 21,248B`（假绿）**；真实常驻在默认空 `startup.json` 下已达 **`21,522B`**（+274B 超限），最坏态达 **`22,440B`**（+1,192B 超限）！`worker-orchestrator` 为 `3,494B ≤ 3,686B`。
- **关键架构约束（来自红队 A PM-2）**：`handbook-budget.ts` 在 `tsconfig.scripts.json` 与 `.github/workflows/fresh-clone.yml` 未构建 `vendor/dsh` 阶段即运行，**严禁直接 import `src/host/prompt/delegation-contracts.ts`**（其值导入了根 `node_modules` 缺席的 `@deepseek-ai/dsh-scope`）；必须先把纯零 vendor 依赖的常量/文案拼装器抽入 `packages/company-pack/src/lib/` 下共享模块，再由 host 与门禁共同消费（`readHandbook` 包装路径长度固定常量，防跨 OS 目录长短抖动）。

## 七、运行态文案硬错与 Replay / 单测耦合图谱

| 位置 | 问题类型 | 耦合与处理方式 |
|---|---|---|
| `packages/company-pack/content/charters/coo.md:13-14` | 泄露 `MANIFEST.json` + 错称仅 5 模板且缺 SOW/UAT/RACI（实际已有 8 个且 `project-services/templates/` 已有 SOW/UAT/RACI） | **零 replay 影响**，可安全直接修 |
| `packages/company-pack/presets/quality-loop-producer/agent.cordis.yml:29`、`presets/quality-loop-verifier/agent.cordis.yml:27`、`content/methods/quality-loop-verifier/*/SKILL.md:11` | 全仓 11 preset 无 bash，却写 producer 跑命令交原始输出（与 `methods/quality-loop-producer/*/SKILL.md` 冲突） | **零 replay 影响**，可安全直接修 |
| `packages/company-pack/presets/{cfo,coo,vp-eng,vp-sales}/skills/*-workflow/SKILL.md` | 4 处逐字复制 `tightened 2026-09-25` 考古尾巴 | **零 replay 影响**，正文可安全剥尾 |
| `packages/company-pack/presets/vp-eng/skills/eng-teaming/SKILL.md`（L14, 18）、`presets/cfo/skills/cfo-workflow/SKILL.md:12,22`、`presets/coo/skills/managed-service-ops/SKILL.md:20`、`presets/ceo/skills/assembling-the-team/SKILL.md:72` | 写旧 `DSH 0.2.2` / `verified 2026-11-08`、`<to fill>` 空格不一致、`Add worker-researcher` 未指 CEO 真实工具名 `subagent_research` | 零 replay 影响，按需顺手统一 |
| `packages/company-pack/presets/_shared/skills/quality-loop/SKILL.md:86-87` | 含 `BUG-056` + `tail -n +2 file \| shasum`（`tests/tools/quality-loop.spec.ts:419` 字面断言） | **强单测耦合**：改文案须同 diff 更 spec |
| `packages/company-pack/src/host/prompt/language-policy.ts`（L30, 38）、`content/AGENTS.md:34`、`src/host/prompt/delegation-contracts.ts:108` | 反转“可能是中文”（实际已全英文）+ 对无 bash 角色重复讲 bash/sleep 禁令 | **强 replay 耦合**：改后须 keyless 跑 `checks/lanes/replay.e2e.ts --refresh` 刷 3–4 份 authored sidecars + `pnpm verify` |
| `packages/company-pack/presets/ceo/skills/fact-finding-playbook/SKILL.md:3` | frontmatter `description` 含 `bash+curl` | **强单测耦合**：`tests/presets/network-channel.spec.ts:172-203` 锁死 frontmatter，只动正文不碰 description |
| `packages/company-pack/content/generic/human-interface.md:29` | `(BUG-005)` 且与 CFO 签核范围政策耦合 | 须与 S1 CFO 夹具/政策决策同定，不单独盲改 |
| 3 组常驻重复文案（`spawn.md:6`↔`team.md:5`、任务板唤醒 3–4 份、journal 历史 3 份、`plan-mode` 6 份 1,091B） | 疑似可合并去重的运行态文本 | **未经 S1 修尺 + 轨 3a 定向非劣效消融，绝不删减** |
