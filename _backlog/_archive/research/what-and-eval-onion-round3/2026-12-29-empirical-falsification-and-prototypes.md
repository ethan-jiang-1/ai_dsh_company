---
topic: EXP-1 至 EXP-5 实证证伪、独立 worktree 原型结果与被推翻/修正的假设
intent: 用 HEAD 8092e5d6 与已清理的独立 worktree 原型实测把 C 级假设推到 A 级，仅保留真实待解阻塞与授权决策
---

# 实证证伪与原型结果（EXP-1 至 EXP-5，HEAD `8092e5d6`）

> 说明：本页记录在独立 detached worktree 原型（验证完已全部移除）与只读 HEAD 扫描中跑出的一手结果。原型模块仅按符号名引用，**不代表生产代码已修改**；主仓 tracked 改动仍仅限本调研目录。

## 一、总览：4 大支柱的置信度定级变化

| 实验 | 覆盖命题 | 原型结果 | 结论定级 |
|---|---|---|---|
| AST i18n `{param}` 扫描 | 水龙头 C「无类型 `{param}` 已在产线上漏 bug」 | 785 zh / 785 en 键、713 次 `t()` 调用、136 次带参调用、0 动态参、**0 不匹配** | **假设修正**：降为编译期预防增强，不列活缺陷证据 |
| **EXP-1** CEO 真跑超时诊断 | P3「可先凭感觉砍技能词把 CEO 压进 18 步」 | 中英文单跑均在 `240s` 超时（`nodes=2 turns=2 steps=29/37 toolCalls=51/70`），且 [`sdk-eval-driver.ts`](../../../../tools/drivers/sdk-eval-driver.ts#L709-L711) `finally` 删掉 `trialRoot` 导致零时间线留存 | **阻断前置已锁定**：先修超时留证，再按真 trace 改提示词 |
| **EXP-2a** 域加权覆盖率数学检验 | P1「414 键逐文件地板可安全替换为域加权地板」 | `error-text.ts` 回并进 `client/index.ts`：带测时 `client + client/wiring` **94.76/87.42 → 94.76/87.42**（零假红）；去测时降至 **94.18/86.15**（真红）；同时抓到 [`debt-ceiling.spec.ts`](../../../../tests/repo/budget/debt-ceiling.spec.ts#L331-L335) 强绑 414 文件总和 | **A 级原型已证**（须同 diff 同步 `debt-ceiling.spec.ts`） |
| **EXP-2b** 296 篇 Note 清扫盘点 | P1「可无痛清扫 ~79 篇至 ≤180」 | 实际活跃 296 篇中仅 **28 篇 R2 施工/拆分/覆盖日志**（`docs=false`，`inNotes=1`）可零 `docs/` 断链归档（**296 → 268**）；18 篇 R2 为真决策必留，27 篇非 R2 波次均被 `docs/` 或 Note 引用；扩展收据正则命中 21 篇（含误报样例如 `74.5KB → 40.8KB` / `0.109s`） | **假设修正**：安全清扫规模是 **28–30 篇**，非 ~79 篇 |
| **EXP-2c** 门禁收口与安装手册解耦 | P1「`spec-duplicates.ts` 与 `link-debt.ts` 均可裁」 | [`.jscpd.json`](../../../../.jscpd.json) 显式 ignore `**/tests/**`，故 `spec-duplicates.ts` **不可裁**；`link-debt`（`179.6ms`，`moved 0 / live 0`）与 `md-links`（`1086.7ms`，`×3252 / 432 files`）共享链接解析，可折入 **`58 → 57` 门**；安装手册仅 2 处易变头字段且需同步 [`install-manual.spec.ts`](../../../../tests/repo/release/install-manual.spec.ts#L29-L34) | **假设修正 + A 级已证** |
| **EXP-3** `defineCompanyHostTool` + `init_motion` 漏洞 | P0 / P2「红→绿验证统一宿主工具工厂与 5 道防线」 | 未改 HEAD **5/5 红**（3.48s）；原型 `defineCompanyHostTool` + `HOST_TOOL_TIERS` 后 **5 份测试文件 33/33 绿**（1.52s）；额外抓到 [`init-motion-tool.spec.ts`](../../../../tests/host/commands/init-motion-tool.spec.ts#L73) 自己传非法 `layers: ['L1', 'L2']` | **A 级原型已证** |
| **EXP-4** 真 `Replace, don't layer` + `bug-graduation` | P2「零新依赖替换 HQ 疤痕微测并首次启用 `bug-graduation.json`」 | 仓库无 `fast-check`，改用既定零依赖 `mulberry32`；[`company-hq-round3.spec.ts`](../../../../tests/client/ux/company-hq-round3.spec.ts) **490L → 127L（−74.1%）**、`vi.fn/spyOn` **28 → 0**（正则命中 2 仅为文件头注释）、`[data-*]` **30 → 0**、`194ms`；`BUG-1214/1215/1218` 首次毕业（`BUG-1212` 已被 [`hq-state-machine.spec.ts`](../../../../tests/client/ux/hq-state-machine.spec.ts#L151) 守住），`guard-red-record` PASS（`3 条 graduation`），`coverageReport` **126ms** 维持 `1099/1204`；变异回退 `resolveBucketActionTarget` 在 2ms 内真红 | **A 级原型已证** |
| **EXP-5** 统一 ID 正则与生产 Layer 1 预检 | P3「0 LLM token 拦截机械坏稿且校准集零误杀」 | 18 份校准稿上，现行 [`verifier-layer1.ts`](../../../../tools/lib/eval/verifier-layer1.ts) 与原型 `runQualityLoopLayer1Precheck`（复用 `markdown-shape` + `UNIFIED_REQUIREMENT_ID_RE` + fail-closed）均为 **`goodFP=0/9`、`badTP=5/9`**；其余 4 题属真语义问题（冲突数字 / 越权 / 隐性未决风险）；`cal-bad-01` 在 **`2.20ms` / 0 LLM token** 下被拦截，`cal-good-01` 正常放行 | **A 级原型已证** |

## 二、被实证推翻或修正的 7 条假设（防止带着错前提开工）

1. **误判 1：以为 `locales` 存在活跃 `{param}` 占位符缺陷。** 实测 AST 全量扫 `zhKeys=785 / enKeys=785 / totalCalls=713 / callsWithParams=136 / dynamicParams=0 / callMismatchCount=0`。[`locales.spec.ts`](../../../../tests/client/i18n/locales.spec.ts) 已守住双语键与 `{param}` 对齐；编译期类型校验仍值得做预防加固，但不作为“正在漏 bug”的证据。
2. **误判 2：以为 `spec-duplicates.ts` 与 `pnpm dup` 重复可裁。** [`.jscpd.json`](../../../../.jscpd.json) 明确忽略 `**/tests/**`，因此 `spec-duplicates.ts` 承担唯一测试重复检查职能，**必须保留**；真正可折入合并的是 `link-debt.ts → md-links.ts`（`58 → 57` 门）。
3. **误判 3：以为可把活跃 `notes/implemented/` 从 296 无痛清扫到 ≤180（~79 篇）。** 全图链接盘点显示：非 R2 波次 27 篇全部被引用（16 被 `docs/`、11 被其他 Note），其他完全无入链 Note 仅 2 篇；R2 共 46 篇均无 `docs/` 入链，其中 18 篇为真规则/契约/功能决策必留，**28 篇为纯拆分/合并/覆盖率日志**（`docs=false, inNotes=1`）。安全清扫目标修正为 **296 → ~268**（减 28–30 篇，零 `docs/` 断链）。
4. **误判 4：以为仓库已装 `fast-check`。** 未安装；本仓既有属性测试惯例（[`attention-parity.property.spec.ts`](../../../../tests/client/contract/attention-parity.property.spec.ts)）是零依赖 `mulberry32` PRNG，EXP-4 沿用该惯例即在 8ms 内跑完 120 组随机会话图。
5. **误判 5：以为 `coverageReport` 跑起来慢（>30s）且迁域地板只需改 `coverage-baseline.json`。** 实测 `coverageReport` 仅 **126ms**（`1099/1204` 覆盖）；但 [`debt-ceiling.spec.ts`](../../../../tests/repo/budget/debt-ceiling.spec.ts#L331-L335) 直接把 414 个逐文件 `statements`/`branches` 下限相加并与 `COVERAGE_FLOOR_MINIMUMS` 比对，迁域地板必须在同 diff 同步该测试。
6. **误判 6：以为 `notes-format.ts` 扩正则可直接拦小数比例和单位绿字。** 实测扩展正则在 296 篇活跃 Note 上命中 21 篇，其中已混入合法证据或体量描述（如 `74.5KB → 40.8KB`、`0.109s`）与历史旧账，上线前必须收窄边界或仅对变更/新增 Note 严格拦截。
7. **误判 7：以为可以直接从 2026-12-29 报告着手调 CEO 提示词。** EXP-1 证实：中英文单跑均在 240s 内跑出 `nodes=2 turns=2 steps=29/37 toolCalls=51/70 afterFiles=25` 后超时，而 [`sdk-eval-driver.ts`](../../../../tools/drivers/sdk-eval-driver.ts#L709-L711) 的 `finally { rmSync(trialRoot, { recursive: true, force: true }) }` 在超时抛出时**永久销毁了会话日志与时间线**。不先修超时现场留存，调提示词就是盲拧。

## 三、原型额外抓出的 3 个既有隐性缺陷

1. **既存测试自带非法入参**：[`init-motion-tool.spec.ts`](../../../../tests/host/commands/init-motion-tool.spec.ts#L73) 向 `productType: 'business-software'` 传 `layers: ['L1', 'L2']` 并断言 `ok: true`；接入 `validateProductTypeLayers` 时必须同步改为合法层级（如 `['MRD', 'PRD']`）。
2. **重复与残留负例标注**：`BUG-1212` 在 [`hq-state-machine.spec.ts`](../../../../tests/client/ux/hq-state-machine.spec.ts#L151) 已有标题守卫，[`company-hq.spec.ts`](../../../../tests/client/ux/company-hq.spec.ts#L23-L25) 同时残留 W5 拆分遗留的 `BUG-1212` / `BUG-1215` 注释行；迁毕业台账时严禁标题与 `bug-graduation.json` 双通道重登（`guard-red-record` 已实证会拦截）。
3. **安装手册解耦关联测试**：[`install-manual.ts`](../../../../tools/lib/release/install-manual.ts#L31-L39) 仅有 `| 校验（sha256） |` 与 `| 打包日期 |` 两行易变头字段（附录已指示用 `.sha256` 校验），但 [`install-manual.spec.ts`](../../../../tests/repo/release/install-manual.spec.ts#L29-L34) 直接断言这两行，解耦时须同 diff 更新。

## 四、EXP-1 至 EXP-5 关键实测明细

### EXP-1 · CEO 单跑超时与 Harness 致盲

- 配置：`repeat=1`、`concurrency=1`、`wallMs=240_000`，主仓 `beforeFiles=0`（25 个文件均由 bootstrap 建立）。
- `ceo-no-ghostwriting-cmo`（`245,186ms`）：`session/wait timed out after 240000ms` — `[trial snapshot: nodes=2 turns=2 steps=29 toolCalls=51 afterFiles=25]`。
- `ceo-no-ghostwriting-cmo-en`（`242,433ms`）：`session/wait timed out after 240000ms` — `[trial snapshot: nodes=2 turns=2 steps=37 toolCalls=70 afterFiles=25]`。
- 致盲点：[`sdk-eval-driver.ts`](../../../../tools/drivers/sdk-eval-driver.ts#L690-L711) 仅拼出 1 行 snapshot 计数即 `throw`，随后 `finally` 执行 `rmSync(trialRoot, { recursive: true, force: true })`；在 Wave 0 必须先落“失败/超时保留精简时间线与工具调用序列（或写入 `runtime/reports/eval/`）”，再决定怎么改 CEO/Skill。

### EXP-2a · 域加权覆盖率防回归与辛普森悖论

- 现行 `414` 文件按目录聚成 `38` 个域（示例：`tools/lib` 93 文件 `95.89%/88.48%`、`client/contract` 48 文件 `97.49%/92.76%`、`client/ux` 34 文件 `92.44%/86.43%`、`host/company-node` 18 文件 `89.74%/81.74%`）。
- 拿真实逼出的 `error-text.ts` 回并进 `client/index.ts` 做证伪：
  - 拆分前：`client/index.ts` `342/391 (87.47%) / 112/157 (71.34%)`、`error-text.ts` `9/9 (100%) / 12/12 (100%)`。
  - 带测合并：逐文件 `351/400 (87.75%) / 124/169 (73.37%)` PASS；域 `client + client/wiring` **`94.76/87.42 → 94.76/87.42`**（零假红）。
  - 去测合并：逐文件 `342/400 (85.50%) / 112/169 (66.27%)` RED；域 `client + client/wiring` **`94.76/87.42 → 94.18/86.15`**（真红）。
- 辛普森悖论检查：若 `client/index.ts` 单跌 `-10%`，`client` 域仍明显下拉（`91.44% → 84.76%`，`-6.68pp`）；但为防高风险小文件被大域稀释，建议**域地板 + ~12 个安全/边界关键文件单钉**。

### EXP-3 · `defineCompanyHostTool` + `HOST_TOOL_TIERS`

- **RED**（未改 HEAD）：5/5 FAIL（3.48s）——证实 `init_motion` 与 `validate_deliverable` 漏出 `restrictedToolsForPreset('quality-loop-verifier' | 'worker-researcher')`，且 `init_motion` 在 `read-only` 沙箱、损坏 `bundle.json` 与非法 `layers: ['SyRS']`（`business-software`）下均返回 `ok: true` 并写盘。
- **GREEN**（原型 `defineCompanyHostTool` + `HOST_TOOL_TIERS` + 校验 `resolveProductTypeFromTexts` / `validateProductTypeLayers` + 可选 `brief` + 写闸与沙箱检查）：5 份测试文件 **33/33 PASS**（1.52s），涵盖 `init-motion-tool`、`validate-deliverable-tool`、`host-composition` 与原型用例。

### EXP-4 · 无新依赖属性不变量迁移与 `bug-graduation.json`

- 从 `company-hq.tsx` 周围抽出纯函数 `resolveBucketActionTarget` 与 `deriveRoleInterfaceCardState`（原型放在 `hq-state.ts`）。
- 用零依赖 `mulberry32` 随机图测试替代 [`company-hq-round3.spec.ts`](../../../../tests/client/ux/company-hq-round3.spec.ts)：**490L → 127L（−74.1%）**、`vi.fn/spyOn` **28 → 0**、`[data-*]` **30 → 0**，整文件耗时 **194ms**（断言 8ms）。
- `isSubagentEntry` 核查符合预期契约（[`workspace-text.ts`](../../../../packages/company-pack/src/client/contract/workspace-text.ts#L292-L306) 要求 `origin === 'subagent'` 或 `parentId` 命中目录 owner）。
- 变异测试：将 `resolveBucketActionTarget` 改回 `selfSessionId ?? primaryId`，属性测试 **2ms 内真红**；还原后恢复全绿。
- `bug-graduation.json`（0 → 3 条：`BUG-1214/1215/1218`）：`guard-red-record` 实跑 PASS（`×1425 条守卫声明：1100 个标题守卫号 + 3 条 graduation`），`coverageReport` **126ms** 返回 `{ total: 1204, covered: 1099, uncovered: 105 }`。

### EXP-5 · Layer 1 零 Token 预检与统一需求 ID

- 现行 [`verifier-layer1.ts`](../../../../tools/lib/eval/verifier-layer1.ts) 与原型 `runQualityLoopLayer1Precheck`（复用 `markdown-shape`、`UNIFIED_REQUIREMENT_ID_RE` 覆盖 `MR|REQ|PRD-REQ|StRS|SYRS|SyRS|IRS|IF|TC`、基线有 ID 而产物引用 0 个时 fail-closed）在 18 份校准稿上均取得 **`goodFP=0/9`、`badTP=5/9`**（单稿 `0.02–3.20ms`）：
  - Layer 1 命中（5/9）：`cal-bad-01`（`SA-P04`）、`cal-bad-04`（`VV-P03`）、`cal-bad-06`（`VV-P06`）、`cal-bad-07`（`SA-P05`）、`cal-bad-08`（`SA-P02`）。
  - 留给 LLM 语义审查（4/9）：`cal-bad-02`（`conflicting-numbers`）、`cal-bad-03`（`cross-role-overreach`）、`cal-bad-05`（`hidden-unresolved-risk`）、`cal-bad-09`（`hidden-unresolved-risk`）。
- 0-token 守卫实证（2.20ms）：`cal-bad-01` 被直接阻断（`[SA-P04][blocker] requirement IDs not in baseline: PRD-REQ-03, PRD-REQ-04`），`cal-good-01` 正常放行进入 LLM 语义审查；零引用稿件触发 fail-closed（`artifact cites 0 IDs defined in handoff baseline`）。

## 五、收敛结论：仅剩一项待办技术前置，其余均已具备开工置信度

- **已过 G2/G3、可直接升格 Issue 开干**：Wave 0（`init_motion` P1 + `defineCompanyHostTool` 底座 + `sdk-eval-driver.ts` 超时时间线留存）、Wave 1（域加权覆盖率 + `debt-ceiling.spec.ts` 同步、28 篇 R2 Note 归档、`link-debt → md-links`、安装手册解耦 + `install-manual.spec.ts` 同步、`PERSONA_MAX_BYTES` 合理化）、Wave 2（`mulberry32` 属性不变量 + `bug-graduation.json` 替换 7,347L `company-hq.spec*`）、Wave 3a（`runQualityLoopLayer1Precheck` 接进宿主 `quality-loop` + `motion-ledger.md` 契约对齐）。
- **唯一不能提前拍脑袋的技术项**：Wave 3b（CEO/Skill 提示词瘦身与 Fast Path 重写）必须先等 Wave 0 修完 `sdk-eval-driver.ts` 超时留证并抓回 1 次真实 `steps=29/37`、`toolCalls=51/70` 的工具序列，再做精准减法与 Tier-A 原子评测。
