---
topic: Owner 自我质询砍债与 4 张正交候选 Issue 的测试与流程验证计划
intent: 主动证伪砍掉 6 项易造新债或误杀的初版设想，固化 4 张边界正交、自带逐切片红→绿反证与回滚计划的候选 Issue 蓝图
---

# Owner 自我质询与逐切片测试/流程验证计划

> 动筋骨前不写硬验证与回滚计划就是蛮干。本稿先以 Owner 视角砍掉 6 项初版中看似诱人实则有害/高风险的设想，再将剩余高确定性杠杆收敛为 **4 张完全正交、每张均可独立 promote 与验收关闭的候选 Issue 蓝图**，每张细化到切片级测试、红→绿反证、门禁联动与审批/回滚点。

---

## 一、Owner 自我质询：亲手砍掉的 6 项伪杠杆 / 高危陷阱

| 初版设想 | 为什么会造新债或引发事故（实证证伪） | 长期正确的替代裁决 |
|---|---|---|
| **① 在 `prd-gate.ts` 强检所有 `meta.md` 业务必填字段** | 会立刻炸穿 `prd-gate.spec.ts` 25+ 处、`cases.json` 6 道 CEO 行为题及已封存哈希的 `snapshots/replay/company-vp-eng-prd-gate` | 只下沉 **100% 零冲突** 的 `to-fill`/尖括号模板占位符拦截（放 `numbering` 早退前）与 `quality-loop/` 存在时的裁决/blocker 校验 |
| **② 在 `compliance-guards.ts` 用正则扫 prompt 强拦 `drafts/ceo.md` 先行** | 会误杀「已有交付物复审（如 `ceo-cross-func-conflict-preserve` before 盘无 `drafts/ceo.md`）」与「引用历史旧交付物作参考」，制造新的假红补丁链 | 放弃脆弱 prompt 正则；只下沉零误杀的 `wait_agent` `timeout_ms <= 180000` 与 `quality_loop` `method:` 必填（排在冒名检查之后） |
| **③ 新建 `company_motion_meta` / `quality_loop_record` 两个重型新产品工具** | 增加所有高管工具表 token，与 `tool-diet` 瘦身方向相悖；且引入新工具面会扩大测试/replay/文档维护面 | 优先强化既有 `prd-gate`、`verdict-hash-tool`（加 `artifact-sha256` 与 `errorCode`）与 `signoff-tool`（加可选 `artifactSha256`），不新增冗余产品工具 |
| **④ 在 `src/lib/` 与 `src/client/` 全面引入 `zod` 替代手写校验** | `zod` 不在 `dsh.client.inject`，进 `lib/`/`client/` 会打进浏览器包 `lib/client.js` 破坏零外部依赖边界 | 仅在 `src/host/` 复用已有 `zod`；`lib/`/`client/` 保持零依赖单一纯函数校验器 |
| **⑤ 建仓库级 `decisions.tsv` 或 `runtime/goals/` 自动记账框架** | 进 git 撞毁 `one home per fact` 与原决策台账退役决定；`runtime/goals/` 直接打红 `RUNTIME_SLOTS` 封闭九槽硬闸；无人值守长跑违反 `policy §P3` | 不建通用记账框架；仅在 `docs/contracts/runtime.md` 注明需要时可将临时战役轨落于合法 `runtime/reports/goals/`（gitignored） |
| **⑥ 一次性大改 `presets/ceo/skills/` 全文并同步重写 `presets.spec.ts`** | 改动 frontmatter `description` 会炸 `snapshots/replay/company-handbook-smoke`；大规模改 persona/skill 措辞却无 `repeat=3` 活模型回归验证等于盲飞 | 严禁动 `description`；只做“有确定性守卫接盘的定向瘦身”（删 `meta.md` 失效 `grep -c`、删已下沉 `wait_agent` 段落、删 17 处事故考古注记、修过时 `session id`），严格过 `preset-change-definition` |

---

## 二、4 张正交候选 Issue 蓝图（按爆炸半径与确定性排序）

四张卡彼此零阻塞依赖、改动面高度隔离，可按 **W1 → W2 → W3 → W4** 顺序逐张 promote、逐张验收归档（或由用户任选其中 1–2 张先干）：

| 顺位 | 建议优先级 | 候选 Issue 主题 | 核心价值 | 爆炸半径 | 需 API Key？ |
|---:|---|---|---|---|---|
| **W1** | **P0** | 传统软件左头止血：4 处边界穿透、2 处写入竞态、审计绕过封堵与低风险降债 | 消灭真实运行期崩溃/竞态/穿透 + 收紧棘轮防回潮 + 砍半 `srcAsUnknownAs` | 中（纯 `src/` + `checks/lib/company-static-audit.ts`） | 否（100% keyless） |
| **W2** | **P0/P1** | 右头 Eval 假证与漏洞修补、数字纪律（`explain-the-number`）与双编辑清理 | 清除 `failure-classes.md` 过时假证、修 Verifier 盲读/Eval 饱和退化/ITT/禁词漏词、拆 9 模块 mock 与统一 PID 回收 | 低–中（`tools/lib/eval/` + `checks/` + `tests/`） | 否（keyless + `--mock` / `--self-test`；活跑可选） |
| **W3** | **P1** | 智能体内容哈希绑定（三工件）、零误杀守卫下沉与定向 Skill 瘦身 | 堵死裁决/呈交/双签后篡改漏洞、补工具 `errorCode`、零冲突下沉 `to-fill`/`quality-loop`/`wait_agent` 并削薄对应 How 散文 | 中–高（触 `src/host/`、`src/lib/`、`presets/`、`content/`） | 仅在瘦身触碰行为语义时按需补窄活跑 |
| **W4** | **P2** | 维护面 `build-the-lever` 脚本杠杆与 `.agents/skills/` 去官僚瘦身 | 消灭高频归档/入链/查 ADR 机械手工税、压薄 98.8% 硬帽 skill、补子代理精简 kickoff 与反口号条款 | 低（`tools/repo/` + `.agents/skills/` + `docs/`） | 否（100% keyless） |

---

## 三、逐张卡的精确切片、测试与流程验证计划

> **共同流程铁律（全部 4 张卡共用）**：
> - 严守 [docs/policy.md](../../../../docs/policy.md) §P0（`vendor/dsh/` 零字节）、§P2（不破 `MAX_GATES = 58` 与 `MAX_PROBES = 6`）、§P3（自动化轻预算）、§P5（每张卡归档前必须由无历史上下文只读独立子代理跑 `interrogate` 实跑破壁盲审）；
> - 每个切片单独 commit、先写红测再改实现（红→绿留证）、失败整片 revert；
> - 仅在长出可复用守卫/所有权规则时落 `notes/implemented/`（遵守三问准入）。

---

### W1 · 传统软件左头止血与权威 Schema 收口（4 切片）

| 切片 | 精确改动面 | 必须先红后绿的测试与反证 | 切片验证命令 |
|---|---|---|---|
| **W1-S1 · 4 处边界解析穿透止血** | ① `src/lib/` 抽单源纯校验 `CompanySessionPulseSnapshot`，消除 [workspace-text.ts](../../../../packages/company-pack/src/client/contract/workspace-text.ts#L37-L47) 全可选穿透；② 拆无环叶模块 `src/host/ledger/presented-schema.ts`（先判 `schema > 1 → unsupported` 再走 Zod），[presented-ledger.ts](../../../../packages/company-pack/src/host/ledger/presented-ledger.ts#L65-L95) 与 `presented-domain.ts` 共用；③ [catalog-state.ts:44-70](../../../../packages/company-pack/src/host/ledger/catalog-state.ts#L44-L70) 复用 `parseCatalog()`；④ 修 [req-command.ts:182](../../../../packages/company-pack/src/host/commands/req-command.ts#L182)（Zod 校验 `ProductTypeRules`）与 [bootstrap.ts:314](../../../../packages/company-pack/src/host/run-bundle/bootstrap.ts#L314)/`bundle-manifest.ts` 等 JSON `null` 崩溃 | ① 给 `readCompanyPulse` 传 `[]` / `{ presentedCount: 'bad' }` → 必须返回 `undefined`；② 给 `presented-ledger` 传 `{ schema: 2 }` → 必须仍为 `unsupported`，传 `{ __proto__: ... }` 必须剥离且无环依赖；③ 给 `catalog-state` 传非字符串 `kickoff`/`dir` → 必须拒收；④ 给 `req-command` / `bootstrap` 传 JSON `null` / 缺 `layers` → 结构化拒收不抛未捕获 `TypeError` | `pnpm test -- tests/client/contract/ tests/host/ledger/ tests/host/commands/ tests/host/run-bundle/` + `pnpm typecheck` |
| **W1-S2 · 2 处真实写入竞态修复** | ① [hub-store.ts:208-212](../../../../packages/company-pack/src/host/hub/hub-store.ts#L208-L212) `seqWatermarkPath` 改 `writeHostAtomic`（`try/catch (error)` 显式引用 `error` 保 R4 绿）；② 抽按 `canonicalOf(workspace)` 键控的 `collaboration.json` 串行写队列，供 `hub-pulse-sync.ts` 与 `hub-seat-sync.ts` 共用，`hub-seat-sync` 改为 `await fetchImpl` 之后锁内重读再 merge-write；③ `collaboration-seats.ts` 加读宽写严的可选 `schemaVersion`（缺省 v1、`1` 合法、其他 fail-closed） | ① 并发触发 `syncHubSeatSnapshot`（延迟 50ms fetch）与 `setCompanyPulseOptIn(true)` → 落盘同时保留新 seats 与 `pulseOptIn: true`（旧代码必红）；② `collaboration.json` 含 `schemaVersion: 2` / `'1'` → fail-closed，无该字段与 `1` 均通过；③ `hub-store` watermark 走原子写且不破 `BUG-871`/`BUG-1014` | `pnpm test -- tests/host/hub/hub-store.spec.ts tests/host/company-node/ tests/lib/company/collaboration-seats.spec.ts tests/tools/deploy-sim.spec.ts` |
| **W1-S3 · 静态审计补洞 + 低风险降债** | ① [company-static-audit.ts](../../../../checks/lib/company-static-audit.ts#L998-L1025)：`srcRecordUnknown` 纳入 `{ [key: string]: unknown }`，`jsonParseAs` 排除 `as unknown` 后升为棘轮；② 清掉 14 处重复本地 `isRecord`/`asRecord`（统一消费 `lib/shared/guards.ts`）；③ 抽 `errorMessage(error: unknown): string` 清掉 ~74 处 `as Error`；④ 抽 `cordis-introspect.ts` 收拢 ~20 处 `(ctx as unknown as ...)` 并同步下调 `no-unknown-casts-baseline.json` 与 `debt-ceiling.spec.ts` | ① 负例：`{ [key: string]: unknown }` 与 `JSON.parse(s) as Foo` 必须被 `company-static-audit.spec.ts` 拦截，`JSON.parse(s) as unknown` 必须放行；② `pnpm lint` 与 `--strict --strict-surplus` 零冗余 | `pnpm test -- tests/tools/company-static-audit.spec.ts tests/repo/budget/debt-ceiling.spec.ts` + `pnpm lint` + `pnpm typecheck` |
| **W1-S4 · 4 处构造式建模收口** | `BundleManifestValidation`、`DutyConsultReply`/`DutyOwnerAnswer`、`CuratedPresetSettingsState`、`CultivationRecord`（拆 `decision` 判别联合消灭 `cultivation-record.ts:255` `as unknown as`）；清理 `cultivation.ts:535` 唯一 `@deprecated` | 全量既有单测 + 边界非法组合（如 `{ ok: true, failure: 'timeout' }`）无法通过类型检查（`@ts-expect-error` 或单测验证） | `pnpm typecheck && pnpm test && pnpm smoke:surface` |

---

### W2 · 右头 Eval 假证止血、数字纪律与双编辑清理（4 切片）

| 切片 | 精确改动面 | 必须先红后绿的测试与反证 | 切片验证命令 |
|---|---|---|---|
| **W2-S1 · 假证修正 + Verifier 读取核真 + 禁词统一** | ① 修正 [tests/failure-classes.md](../../../../tests/failure-classes.md)（L20）明确标明旧 `J=1.0` 为盲化前历史记录、盲化后 `--order-swap` 待实跑；② 在 `verifier-calibration.ts` 抽纯函数 `auditVerifierReadEvidence(timeline, { artifactPath, methodPack })` 并接入 `verifier-calibration-audit.ts` `--live` 与 `--self-test`（缺失读取即降级 `unverified` 并阻断）；③ 收口两套语料共享同一上下文禁词表（补齐 `experiment`/`compare`/`arena` + 统一 `test`/`score` 上下文短语）并将 `sdk-eval-preset-bridge.ts` 路径中性化 | ① 合成 timeline：双读绿 / 漏读 `artifactPath` 红 / 漏读 `methodPack` 红 / `ok: false` 红；② 11 处真实业务词（`Compare webhook...`、`integrity test`、`Anomaly Scorer`、`Test Case`）必须全绿，而 `compare candidates`/`eval experiment`/`blind arena` 必须全红；③ `sdk-eval-driver.ts` 源码零 `eval` 桥接路径残留 | `pnpm test -- tests/tools/behavior-eval-corpus.spec.ts tests/tools/verifier-calibration.spec.ts tests/tools/verifier-calibration-coverage.spec.ts` + `npx tsx checks/audit/verifier-calibration-audit.ts --self-test` |
| **W2-S2 · `behavior-eval` 饱和态、ITT/PP 与 `explain-the-number`** | ① `behavior-eval.ts`：`SuiteTrialsSummary` 增 `saturated`、`wilsonPooledSigma`、`byTier`（`regression`/`capability`）；`evaluateNoiseFloor` 饱和时退回 `wilsonPooledSigma` 防 `sigma=0` 假显著；② `behavior-eval.entry.ts`：trial 级 `try/catch` 写 `outcome: 0` + 可选 `trialError`，报告输出 `explain` 块（`itt`/`pp`/`byTier`/`failedCases`/`retryMaskedCases`/`noiseFloorNote`）；终端门控按 `regression` 硬拦、`capability` 报数（加 `--strict-capability` 可选）；③ `scale-budget.spec.ts` 与 `ask-latency-probe.ts` 补 spread 输出 | ① `repeat=3` 全对/全错时 `saturated === true && effectiveNoiseSigma > 0`（旧代码为 `0` 必红）；② 注入 1 条 trial 异常时进程落盘完整报告且 `itt < pp`、`erroredTrials === 1` 且 `outcome === 0`；③ `parseBehaviorEvalArgs` 严格 `toEqual` 零破坏；④ `--preflight-only` 与 `--mock --repeat 3` 全绿 | `pnpm test -- tests/tools/behavior-eval.spec.ts tests/tools/behavior-eval-cases.spec.ts tests/repo/budget/scale-budget.spec.ts` + `npx tsx checks/lanes/behavior-eval.entry.ts --preflight-only` + `npx tsx checks/lanes/behavior-eval.entry.ts --mock --repeat 3` |
| **W2-S3 · 双编辑违例清理** | ① [duty-host.ts](../../../../packages/company-pack/src/host/company-node/duty-host.ts#L52-L60) 增可选 `deps?: Partial<DutyHostDeps>`，[duty-host.spec.ts](../../../../tests/host/company-node/duty-host.spec.ts#L116-L197) 删 9 块 `vi.mock`（3 个走真实现、其余走轻 `deps`），同步核正 `docs/testing.md:45` 白名单（另评估 `lease-proc.spec.ts` 加 `readProcText` 注入）；② [client-face.spec.ts:55-76](../../../../tests/client/wiring/client-face.spec.ts#L55-L76) 与 [client-css.spec.ts:158-165](../../../../tests/client/ui/client-css.spec.ts#L158-L165) 改行为断言、去源码正则/选择器顺序锁 | 删 `vi.mock` 后全量 `duty-host.spec.ts` 仍覆盖全部 4 条异常分支；重排 `.wk-role-badge` CSS 顺序或封装 `registerCompanySlot` helper 后 spec 仍绿（第二刀通过），改坏实际行为立刻红（第一刀通过） | `pnpm test -- tests/host/company-node/duty-host.spec.ts tests/client/wiring/client-face.spec.ts tests/client/ui/client-css.spec.ts` |
| **W2-S4 · 真入口 PID 进程组安全回收与薄 `feature map`** | ① 在 `tools/drivers/` 下抽轻量进程组清理模块（`process-group`，复用 `release-process.ts` `-pid` + `EPERM`/`ESRCH` + `SIGKILL` 升级），统一 `preset.entry`、`client-load.entry`、`replay.e2e`、`lane-harness`、`cdp-driver`；② 在 [docs/guides/cdp-probe.md](../../../../docs/guides/cdp-probe.md) 原地补薄版 `feature map`（守 `doc-budget`） | 新增 `process-group` 单测（含子进程树干净退出、僵死进程 SIGKILL 升级、已退出进程 `ESRCH` 幂等）；`face-boundaries.spec.ts` 与 `doc-budget` 全绿；实跑 `client-load.entry` / `preset.entry` 无孤儿进程残留 | `pnpm test -- tests/repo/structure/face-boundaries.spec.ts` + `pnpm verify` + `pnpm smoke:surface` |

---

### W3 · 智能体内容哈希绑定、零误杀守卫下沉与定向 Skill 瘦身（4 切片）

> ⚠ 本卡动及产品运行面与 `presets/`，**强制叠加执行 [preset-change-definition](../../../../.agents/skills/preset-change-definition/SKILL.md)**。

| 切片 | 精确改动面 | 必须先红后绿的测试与反证 | 切片验证命令 |
|---|---|---|---|
| **W3-S1 · 三工件向后兼容内容哈希绑定 + 工具 `errorCode`** | ① `presented-ledger` 增可选 `finalSha256`（`presented-schema` + `stateFromRecord` + `mergePresented` 全透传 + null-proto）；② `signoff.ts` `renderSignoffRecord` + `signoff-tool.ts` 增可选 `artifactSha256`（无 `deliverableSlug` 或文件不存在时不阻断）；③ `verdict-hash.ts` + `tools/lib/company/quality-loop.ts` + `verdict-hash.mjs` **三方孪生同步**增可选 `artifact-sha256`；④ `verdict-hash-tool.ts` 与 `cultivation_propose` 补结构化 `errorCode` 枚举 | ① 呈交后篡改 `final.md` → 账本哈希比对检出漂移；旧账本无 `finalSha256` 正常读；② 签批传 `deliverableSlug` 且草案存在 → 写入 `- artifactSha256: <hex>`，不传时逐字节不变；③ 三方 parity 单测全绿 + 裁决后改产物触发 `artifact-sha256` 不匹配；旧 verdict 无该字段豁免；④ 每类工具错误返回稳定 `errorCode` | `pnpm test -- tests/host/ledger/ tests/host/commands/signoff-file.spec.ts tests/lib/accounting/signoff.spec.ts tests/tools/quality-loop.spec.ts tests/host/cultivation/` |
| **W3-S2 · 零冲突守卫下沉（`prd-gate` + `compliance-guards`）** | ① `prd-gate.ts`（放在 `numbering` 早退前）：拦截 `meta.md` 残留 `to-fill`/模板占位符；仅当 `deliverables/<slug>/quality-loop/` 存在时校验 `verdict-r*.md` `body-sha256`、可选 `artifact-sha256` 与无未决 `blocker`；② `compliance-guards.ts`：拦截 `wait_agent` `timeout_ms > 180_000`；拦截 `quality_loop_produce/verify` 缺 `method:`（**排在冒名校验之后**）及在 producer 仍活跃时并发 `quality_loop_verify` | ① `meta.md` 含 `to-fill` 时 `present` 必被拒，既有 25+ 极简 `meta.md` 与 `company-vp-eng-prd-gate` replay 100% 绿；② 目录有损坏/未决 blocker `verdict-r1.md` 时 `present` 必被拒，无 `quality-loop/` 目录零影响；③ `wait_agent({ timeout_ms: 600000 })` 被拒、`{ timeout_ms: 180000 }` 与 `{}` 放行；④ `compliance-guards.spec.ts:1670` 冒名校验仍绿、合法角色缺 `method:` 被拒 | `pnpm test -- tests/host/commands/prd-gate.spec.ts tests/host/delegation/compliance-guards.spec.ts` + `npx tsx checks/lanes/replay.e2e.ts` |
| **W3-S3 · 定向 Skill 瘦身与脆弱锁清理** | ① 删 [content/templates/meta.md](../../../../packages/company-pack/content/templates/meta.md)（L10-L14）过时 `grep -c "to-fill"` 与 G1–G4 过程散文；② 修正 [delegation-policy/SKILL.md](../../../../packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md)（L36）旧 `session id` 寻址；③ 剥离 CEO 两份 skill 中的 17 处事故考古注记与已下沉的 `wait_agent`/机械规则，**严禁改动 frontmatter `description`**；④ 同步把 `presets.spec.ts:448-449` 等已被代码守卫接管的脆弱措辞锁迁为守卫行为测，保留全部 🔒 单源与红线断言 | `tests/presets/` 全部 18 个 spec 全绿；`company-handbook-smoke` replay 零差异；`content-single-home` / `handbook-budget` / `product-type-sources` 全绿；真挂载 `preset.entry.ts` 全绿 | `pnpm test -- tests/presets/ tests/content/` + `pnpm verify` + `source tools/dev/env.sh && npx tsx checks/lanes/preset.entry.ts` + `npx tsx checks/lanes/replay.e2e.ts` |
| **W3-S4 · 人工在场窄活跑复核（条件触发）** | 若 W3-S3 瘦身触动了 CEO 组队/主持判断句（而非仅删事故注记与已下沉规则），在人工在场预算下跑 `behavior-eval.entry.ts` 受影响子集（`--repeat 3`）对比基线，确认零退化 | 回归子集 `Rc=1, Mb=0`、零雷区命中、无核心红线 NFR | `source tools/dev/env.sh && npx tsx checks/lanes/behavior-eval.entry.ts --preflight-only` + 按需窄活跑 |

---

### W4 · 维护脚本杠杆与 `.agents/skills/` 去官僚瘦身（3 切片）

| 切片 | 精确改动面 | 必须先红后绿的测试与反证 | 切片验证命令 |
|---|---|---|---|
| **W4-S1 · 3+1 个 `build-the-lever` 确定性小脚本** | ① 在 `tools/repo/` 下新增 `backlog-close` 脚本（纯逻辑放 `tools/lib/repo/`：翻出口 status/状态行 + `git mv` + 相对链层级重写 + 双边索引 + 失活 research 迁移 + `--dry-run`）；② 在 `tools/repo/` 下新增 `notes-archive` 脚本（`git mv` + 第 4 行 `Archived:` + 全仓活文档入链重写 + 调 `notes-seal` + `--dry-run`）；③ [notes-audit-probe.ts](../../../../probes/analyze/notes-audit-probe.ts#L20-L39) 增 `--for-diff`（批量查 `git diff` 全部 `Owns` Note + `rejected/` 护栏）；④ `package.json` 暴露既有 `build-client.ts` 并替换 [_backlog/methods/bug-fix.md](../../../methods/bug-fix.md)（L30）手拼长命令；同步压薄 [docs/reference/commands.md](../../../../docs/reference/commands.md) 腾出预算并跑 `checks-index.ts --write` | ① 临时沙盒目录实测 `backlog-close` 结一张 bug 卡 + 一张 issue 卡（含失活 research），跑 `backlogLivenessProblems` 必须零错；② 临时沙盒实测 `notes-archive` 归档 Note 并改写活文档入链且不触归档件出链；③ `notes-audit-probe --for-diff` 返回精准 Note 与 rejected 护栏；④ 全部 5 道维护门（`script-triggers` / `script-index` / `command-refs` / `doc-budget` / `face-boundaries`）绿 | `pnpm test -- tests/tools/backlog-liveness.spec.ts tests/tools/notes-audit.spec.ts tests/checks/notes-audit-cli.test.ts tests/repo/structure/face-boundaries.spec.ts` + `pnpm verify` |
| **W4-S2 · `.agents/skills/` 瘦身与子代理精简 kickoff 合同** | ① 瘦身 `close-out-definition`（从 8,093B 压至 ≤6,500B，**保留 `vendor/dsh` + `policy.md#p0-` 链接**）、`test-asset-definition`、`company-ui-change-definition`（抽离重复 P0 样板与组件级实现细则）；② 在 [dev-loop.md](../../../../docs/guides/dev-loop.md) 与 [close-out-definition](../../../../.agents/skills/close-out-definition/SKILL.md) 补「`kickoff bar` 即全部 bar + 可逆自决 vs 4 类不可逆暂停 + 写码前拍两套互斥 `named data shape`」与「命名原则须点名改变了哪一具体决策（禁稻草人备选）」 | `doc-budget`、`vendor-pin`、`nav-count-claims`、`command-refs`、`md-links`、`live-pointer-paths.spec.ts`、`window-contract.spec.ts` 全部全绿；确认每篇受改 `docs/` 仍满足 5% headroom 与 20% slack | `pnpm verify && pnpm test -- tests/repo/docs/ tests/tools/window-contract.spec.ts` |
| **W4-S3 · 自治前置、陌生域 prototype 接口与 `runtime/reports/goals/` 说明** | ① [policy.md](../../../../docs/policy.md) §P1/§P3 补“新自治循环先人工陪跑 + transcript 固化校准”与“每阶段拉停产线回退权”，并将 §P3 三上限补登进 §P7；② [dev-loop.md](../../../../docs/guides/dev-loop.md) §2 显式接通“陌生域 `runtime/tmp/` ≤10min 一次性 scratch prototype（丢弃）→ 带真实形状进 Plan Mode”；③ [docs/contracts/runtime.md](../../../../docs/contracts/runtime.md) 在既有 `reports/` 槽下登记可选临时 `reports/goals/` 战役 TSV（gitignored，不改 `RUNTIME_SLOTS` 九槽） | `runtime-layout.spec.ts`、`doc-budget`（严守 `policy.md` 16,384B 与 `dev-loop.md` 11,776B 5% headroom 与 350 字单行墙）全绿 | `pnpm verify && pnpm test -- tests/repo/structure/runtime-layout.spec.ts` |

---

## 四、给用户的拍板选项（如何从研究转入落地）

研究题现已把**实证基线、05 包消化、6 项砍债与 4 张正交卡的逐切片测试/流程验证计划**全部算清，当前保持 `status: 调研中`，等你确认以下拍板后再翻 `已定性` 并 promote issue：

1. **最稳起步（推荐）**：先将 **W1（传统软件左头止血）+ W2（右头 Eval 假证/漏洞与双编辑清理）** 升格为 2 张独立 `待落地` Issue 并优先落地——100% keyless、零模型费、不碰 `presets/`、立刻堵死 6 个真实代码/竞态洞与 4 个 Eval/假证洞。
2. **中枢推进**：W1+W2 收口后，再单独升格 **W3（智能体内容哈希 + 零误杀守卫 + 定向 Skill 瘦身）** 与 **W4（维护脚本杠杆 + Skill 反官僚）**，每张单独验收与独立盲审。
3. **或按需裁切**：你也可以直接点名哪几张要 promote、哪几项切片要增删，我再把选中的卡正式立进 `_backlog/issues/` 并开始逐切片红→绿实施。
