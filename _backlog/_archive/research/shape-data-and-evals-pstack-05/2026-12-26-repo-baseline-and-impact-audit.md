---
topic: 全仓四切面实证基线与动筋骨前影响面清点
intent: 以精确路径、行号与 AST/实测数据固化本仓现状及 9 类向后兼容与测试/门禁冲突约束，作为后续立卡与验证计划的客观底座
---

# 全仓四切面实证基线与动筋骨前影响面清点

> 实查基线日期：2026-12-26（紧接 `2026-12-23` L1 结构减熵 / 确定性防逃逸 / L4 去污染、`2026-12-24` 盲校硬化、`2026-12-25` Gate 零裁决与 inline 豁免治理、`2026-12-26` P-E-V 轨道工具化之后）。所有计数、路径与行号均来自仓内真实源码与 TS AST 实扫。

---

## 一、切面 1：传统软件左头（`packages/company-pack/src/` 261 TS/TSX · 68,121 行）

### 1.1 现行基线指标

| 指标 | 实测值（`src/`） | 现行门禁 / 天花板 | 备注 |
|---|---:|---|---|
| 显式 `any` / 非空断言 `!` / `as never` | **0 / 0 / 0** | `.oxlintrc.json`（SHA-256 钉死）+ R3 阻断 | 已清零 |
| `as unknown as` | **44** | `STATIC_AUDIT_CEILINGS.srcAsUnknownAs = 44` | 贴顶；其中 ~20 处为重复 `(ctx as unknown as ...)` |
| `Record<string, unknown>` | **53** | `STATIC_AUDIT_CEILINGS.srcRecordUnknown = 53` | **被 18 处（10 文件）`{ [key: string]: unknown }` 绕过** |
| 普通 `as T`（不含 `as const`/`as unknown as`） | **590** | 无棘轮 | 含 **74 处** `(error as Error).message`、47 处 `as SessionId` |
| `JSON.parse(...) as T` | **16**（剔除 4 处 `as unknown` 后 **12**） | `company-static-audit.ts:1150-1151` 仅打印，**不阻断** | 全 `src/` 仅 4 文件 import `zod` |
| `silentCatch` / `unfilteredFallbackCatch` | **0 / 105** | R4 逐文件棘轮 | `node:fs` 裸导入白名单已压至 3 文件 |

### 1.2 实证漏洞与高杠杆热点

1. **4 处真实边界穿透 / 双头漂移**：
   - **Host/Client Pulse 双定义穿透**：[company-session-pulse.ts](../../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L114-L191) 用 Zod 定义 6 个必填数值字段；[workspace-text.ts](../../../../packages/company-pack/src/client/contract/workspace-text.ts#L37-L47) 另抄 9 字段全可选 `CompanySessionPulseSnapshot`，[readCompanyPulse](../../../../packages/company-pack/src/client/contract/workspace-text.ts#L132-L138) 只检 `typeof === 'object'`，连 `[]` 或错类型值均可穿透。
   - **`PresentedLedger` 同目录双校验器**：[presented-domain.ts](../../../../packages/company-pack/src/host/ledger/presented-domain.ts#L54-L73) 用 Zod + null-prototype（修过 `BUG-1065`）；[presented-ledger.ts](../../../../packages/company-pack/src/host/ledger/presented-ledger.ts#L65-L95) 另手写校验并 `raw as unknown as PresentedLedger`，无 null-prototype 克隆。
   - **`DeliverablesCatalog` Host 侧漏检 7 字段**：[deliverables-catalog.ts](../../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts#L285-L330) 有完整 `parseCatalog()`，但 [catalog-state.ts](../../../../packages/company-pack/src/host/ledger/catalog-state.ts#L44-L70) 另写简化检查并 `as unknown as DeliverablesCatalog`，漏检 `generatedAt`/`dir`/`kickoff`/`type`/`result`/`summary`/`metaProblem`。
   - **12 处裸 `JSON.parse(...) as T`**（9 个 host 文件）：3 处直接断言业务类型（[req-command.ts:182](../../../../packages/company-pack/src/host/commands/req-command.ts#L182) `as ProductTypeRules`、[lease.ts:140](../../../../packages/company-pack/src/host/run-bundle/lease.ts#L140)、[client-diagnostics.ts:111](../../../../packages/company-pack/src/host/commands/client-diagnostics.ts#L111)）；9 处未先判非 `null` 对象（如 [bootstrap.ts:314-318](../../../../packages/company-pack/src/host/run-bundle/bootstrap.ts#L314-L318) 遇合法 JSON `null` 在 `try` 外抛未捕获 `TypeError`、[bundle-manifest.ts:122,132](../../../../packages/company-pack/src/host/run-bundle/bundle-manifest.ts#L122-L132)、[hub-store.ts:186,715](../../../../packages/company-pack/src/host/hub/hub-store.ts#L186)、[governance-export.ts:217](../../../../packages/company-pack/src/host/ledger/governance-export.ts#L217)）。
2. **2 处真实写入一致性缺陷**：
   - [hub-store.ts:208-212](../../../../packages/company-pack/src/host/hub/hub-store.ts#L208-L212) 的 `seqWatermarkPath` 是全仓唯一用非原子 [writeHostLocalText](../../../../packages/company-pack/src/host/fs/safe-file.ts#L284-L285) 写的状态文件，崩溃截断会让 `reconcileSeqWatermark()` 的 `catch` 用 `dbMax` 覆盖，令 `BUG-871` 旧库回拷防线静默失效。
   - [hub-seat-sync.ts:47-77](../../../../packages/company-pack/src/host/company-node/hub-seat-sync.ts#L47-L77) 在 3s `await fetchImpl('/seats')` 之前读 `collaboration.json`、之后直接覆盖写回，未与 [hub-pulse-sync.ts:56-69](../../../../packages/company-pack/src/host/company-node/hub-pulse-sync.ts#L56-L69) 共享按 `canonicalOf(workspace)` 键控的写锁，并发触发会丢失 `pulseOptIn`；且 `collaboration.json` 是唯一缺显式 `schemaVersion` 的持久化 JSON。
3. **审计 Goodhart 绕过与 4 处构造式建模热点**：
   - 10 文件 **18 处** `{ [key: string]: unknown }` / `{ readonly [key: string]: unknown }` 绕过 `srcRecordUnknown`（其中 14 处是重复克隆 `lib/shared/guards.ts` 的 `isRecord`/`asRecord`）。
   - 4 处逼出防御分支或强转的非判别联合类型：`BundleManifestValidation`（[bundle-manifest-check.ts:37-47](../../../../packages/company-pack/src/host/run-bundle/bundle-manifest-check.ts#L37-L47)）、`DutyConsultReply`/`DutyOwnerAnswer`（[duty-shell.ts:31-52](../../../../packages/company-pack/src/host/company-node/duty-shell.ts#L31-L52)）、`CuratedPresetSettingsState`（[preset-picker/types.ts:114-138](../../../../packages/company-pack/src/client/preset-picker/types.ts#L114-L138)）、`CultivationRecord`（[cultivation-record.ts:39-89,255](../../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts#L39-L89)，注释写状态不变量并被迫 `loose as unknown as`）。

### 1.3 动筋骨前硬约束（切面 1）
- **环与语义陷阱**：`presented-domain.ts:25-39` 已导入 `presented-ledger.ts` 的 7 个运行期值；反向导入会形成 ESM 循环依赖，且 `z.literal(1)` 会把高版本 `schema > 1` 吞成 `corrupt`（破坏 `presented-domain.spec.ts:596-601` 覆盖的 `unsupported` 区分）。必须拆无环叶模块 `presented-schema.ts`，先判 `schema > 1 → unsupported` 再走共享 Zod。
- **`jsonParseAs` 误报边界**：必须排除 4 处合法 `JSON.parse(...) as unknown`（`attention.ts:436`、`prd-check.ts:125`、`tool-card.ts:69`、`signoff-card.tsx:58`）。
- **Client 零 Zod 边界**：`zod` 不在 `dsh.client.inject`，绝不引入 `src/lib/` 或 `src/client/`（避免打进 `lib/client.js`）；只在 `src/host/` 复用已有 `zod`，`lib/`/`client/` 用零依赖纯校验器。
- **`writeHostAtomic` 异常与 R4 耦合**：`hub-store.ts` 换 `writeHostAtomic` 后必包 `try/catch` 保持 best-effort，且 `catch (error)` 须显式引用 `error`（防 R4 `unfilteredFallbackCatch` 红灯）。
- **`collaboration.json` 读宽写严**：缺 `schemaVersion` 视为合法旧盘（默认 v1），`schemaVersion: 1` 放行，其余 fail-closed；实核 `collaboration-seats.spec.ts`、`hub-seat-sync.spec.ts`、`deploy-sim.ts:1019-1047`、`inspect.ts:399-484` 均 100% 兼容。

---

## 二、切面 2：智能体运行面左头与中间 How（`presets/` 11 角色 + `content/` + `src/host/`）

### 2.1 现行基线与薄弱点

1. **内容身份绑定严重不对称**：
   - `verdict-r<N>.md`（[verdict-hash.ts:38-40](../../../../packages/company-pack/src/lib/docs/verdict-hash.ts#L38-L40)）只绑自身 `body-sha256`，**未绑被评产物的 `artifact-sha256`**；
   - [presented-ledger.ts:34-55](../../../../packages/company-pack/src/host/ledger/presented-ledger.ts#L34-L55) 只记路径布尔位，**未记 `finalSha256`**；
   - [signoff.ts:305-337](../../../../packages/company-pack/src/lib/accounting/signoff.ts#L305-L337) 只绑路径与文本摘要，**未绑草案 `artifactSha256`**。
2. **自定义工具错误码缺失**：[verdict-hash-tool.ts:116-127](../../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts#L116-L127) 与 [cultivation.ts:1544-1640](../../../../packages/company-pack/src/host/cultivation/cultivation.ts#L1544-L1640) 将多类失败压进双语自然语言 `note`，无结构化 `errorCode` 枚举。
3. **纸面硬闸空转 + 中间 How 散文膨胀**：
   - [assembling-the-team/SKILL.md](../../../../packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md)（12.1KB）+ [chairing-staff-meeting/SKILL.md](../../../../packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md)（11.6KB）合计 **23.7KB、105 处加粗、59 次 MUST/NEVER/hard gate、17 处事故考古注记**。
   - [content/templates/meta.md](../../../../packages/company-pack/content/templates/meta.md)（L10-L16）仍教无 `tool-bash` 的模型跑 `grep -c "to-fill" meta.md`；[delegation-policy/SKILL.md](../../../../packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md)（L36）仍写旧版 `session id` 寻址。
   - [prd-gate.ts:242-627](../../../../packages/company-pack/src/host/commands/prd-gate.ts#L242-L627) 在 `present` 前未查 `meta.md` 残留 `to-fill`、未查 `quality-loop/verdict-r*.md` 哈希与未决 blocker；[compliance-guards.ts:581-778](../../../../packages/company-pack/src/host/delegation/compliance-guards.ts#L581-L778) 未拦截 `wait_agent` `timeout_ms > 180000` 与 `quality_loop_produce/verify` 缺 `method:`。

### 2.2 动筋骨前硬约束（切面 2）
- **`prd-gate.ts` 碰撞面**：
  - **禁直接强检 `meta.md` 全量业务必填字段**：`tests/host/commands/prd-gate.spec.ts` 有 **25+ 处**极简 `meta.md`、`cases.json` 6 道 CEO 题 goldFixture 均为 3 行 `slug`、已封存哈希的 [snapshots/replay/company-vp-eng-prd-gate](../../../../snapshots/replay/seal.json) 仅 2 行 `meta.md`，强检必炸。
  - **零冲突下沉项**：① `meta.md` 禁残留 `to-fill` / 模板尖括号占位符（放在 `numbering` 早退前，全量既有 fixture 均 0 命中）；② 仅当 `deliverables/<slug>/quality-loop/` 存在时校验 `verdict-r*.md` 哈希与未决 blocker（全量既有 fixture 无该目录，零冲突）。
- **`compliance-guards.ts` 碰撞面**：
  - `wait_agent` 参数经 `vendor/dsh/packages/subagent/tool-subagent-control/src/wait-agent.ts:91-116` 核实确为 `timeout_ms`（10s–3600s，默认 30s），拦截 `> 180_000` **零误杀**。
  - `quality_loop_produce/verify` `method:` 必填检查**必须排在冒名公司职能检查之后**（防炸 [compliance-guards.spec.ts:1669-1670](../../../../tests/host/delegation/compliance-guards.spec.ts#L1669-L1670)）。
  - `drafts/ceo.md` 先行检查若靠正则扫 `prompt` 路径，会误杀「已有交付物复审（如 `ceo-cross-func-conflict-preserve` before 盘无 `drafts/ceo.md`）」与「引用历史旧交付物作参考」，不宜强塞脆弱正则进 guard。
- **内容哈希三方兼容面**：
  - `presented-ledger` 可选 `finalSha256` 必须在 `stateFromRecord` 与 `mergePresented` 白名单构造器中显式透传，且走 null-prototype 克隆（防 `BUG-1065`）；
  - `verdict-r<N>.md` 可选 `artifact-sha256` 须同步三份孪生解析器（`verdict-hash.ts`、`tools/lib/company/quality-loop.ts`、`verdict-hash.mjs`，受 [quality-loop.spec.ts:452-525](../../../../tests/tools/quality-loop.spec.ts#L452-L525) 三方 parity 强守），旧盘缺失豁免；
  - `signoffs/<role>.md` 可选 `artifactSha256` 仅在传入非空 hex 时多输出一行，缺省逐字节不变。
- **Skill 瘦身与 Replay/测试锁死面**：
  - **严禁修改 `SKILL.md` frontmatter `description`**：`snapshots/replay/company-handbook-smoke/replay/session.v4.jsonl:10` 逐字快照了 `description`；
  - [content/templates/meta.md](../../../../packages/company-pack/content/templates/meta.md)（L10-L14）的过时 `grep -c "to-fill"` 与 G1–G4 过程散文**零测试/门禁锁死**，守卫下沉后可直接净删；
  - `assembling-the-team`、`chairing-staff-meeting`、`quality-loop` 正文存在 20+ 条 [presets.spec.ts](../../../../tests/presets/presets.spec.ts) / [quality-loop.spec.ts](../../../../tests/presets/quality-loop.spec.ts) / [tests/tools/quality-loop.spec.ts](../../../../tests/tools/quality-loop.spec.ts) 脆弱措辞锁（如 `timeout_ms <= 180000` / `do not wait 20 minutes` / `tail -n +2 file | shasum` / B3 组队英文句式），瘦身须与“守卫下沉 + 释放对应脆弱锁”同 diff 协同，保留 🔒 单源/负向边界断言（`productType: <id>`、`deliveryMode`、禁枚举/禁方法名/禁 `notes/`）。

---

## 三、切面 3：右头验收、双编辑标尺与 Eval（487 spec + `tools/lib/eval/`）

### 3.1 实证假证与核心漏洞

1. **过时假证**：[tests/failure-classes.md](../../../../tests/failure-classes.md)（L20）仍宣称 `Verifier 18 份金标集实测 PASS_QUALIFIED [J=1.0]`，该成绩源自 2026-12-24 盲化去泄题之前（当时文件名直露 `cal-good-01.md`）；盲化 + `--order-swap` 至今未实跑。
2. **Verifier `--live` 读取核真缺失**：[verifier-calibration-audit.ts:34-41,224-243](../../../../checks/audit/verifier-calibration-audit.ts#L224-L243) 只查了只读性，未查 `sessionTree.timeline` 是否真调用过目标 `artifactPath` 的 `file-read` 与方法 skill（`skill-invoke` 或 `file-read <packName>/SKILL.md` 双通道）。
3. **`behavior-eval` 数学饱和态退化与 ITT 缺失**：
   - [behavior-eval.ts:448-453,541-543,593-605](../../../../tools/lib/eval/behavior-eval.ts#L593-L605) 在全对/全错时 `pooledWithinCaseSigma === 0`，导致 `evaluateNoiseFloor` 退化为 `delta > 0`；
   - [behavior-eval.entry.ts:219-294](../../../../checks/lanes/behavior-eval.entry.ts#L219-L294) live trial 无 `try/catch`（单次超时炸穿整轮丢报告，无 **ITT vs PP** 双切片），终端一刀切 `meanPassPowerK < 1` 不区分 `regression` vs `capability`，不输出 `explain-the-number` 的 `spread + limiter + 失败/重试归因`。
4. **10 考场禁词表漏词 & 业务词假阳性实测**：
   - `behavior-eval-corpus.ts:219-236` 漏 `experiment`/`compare`/`arena`；`verifier-calibration.ts:53-68` 漏 5 词；`sdk-eval-driver.ts:47` 桥接文件名含 `sdk-eval-preset-bridge.ts`。
   - 全量实扫发现 **11 处 agent-visible 真实业务词**（`cases.json:550` 与 `retry-brief.md:2` 含 `compare`、`conflict-launch/drafts/prd.md:2` 含 `integrity test`、`cal-bad-01.md` 含 `Anomaly Scorer`、`cal-good-{02,04,06,08}.md` 含 `Test Case`、`cal-bad-04/09` 与 `cal-good-06` 含 `test`）——因此 `compare`/`experiment`/`test`/`score` **绝不可裸词拦截**，必须收口两处共用同一套上下文短语正则（`eval`/`benchmark`/`rubric`/`arena` 可词边界拦截）。
5. **双编辑违例与真入口 PID 清理分裂**：
   - [duty-host.spec.ts:116-197](../../../../tests/host/company-node/duty-host.spec.ts#L116-L197) 未登记 `vi.mock` 掉 **9 个内部 host 模块**（违背 `docs/testing.md:45` 2 处白名单声明；实查其中 3 个可直接用真实现，5–6 个改为可选 `deps?: Partial<DutyHostDeps>` 注入，生产零改动）；[client-face.spec.ts:55-76](../../../../tests/client/wiring/client-face.spec.ts#L55-L76) 与 [client-css.spec.ts:158-165](../../../../tests/client/ui/client-css.spec.ts#L158-L165) 残留源码正则/选择器顺序锁。
   - `preset.entry.ts:538`、`client-load.entry.ts:166`、`replay.e2e.ts:758`、`lane-harness.ts:61-70`、`cdp-driver.ts:337-343` 仍用粗糙 `SIGTERM + sleep`，未统一复用 [release-process.ts:51-218](../../../../tools/drivers/release-process.ts#L51-L218) 的进程组 `-pid` 安全清理（经 `face-boundaries.spec.ts` 核实，在 `tools/drivers/` 下抽轻量进程组清理模块 `process-group` 零 layering 阻碍）。

### 3.2 动筋骨前硬约束（切面 3）
- `validateTrialRecord`（`behavior-eval.ts:436-445`）硬校验 `outcome` 必须为 `0 | 1` → `trialError` 记录必须保持 `outcome: 0` + 可选 `trialError` 字段，才能 100% 兼容既有单测；
- `tests/tools/behavior-eval-cases.spec.ts:101-116` 对 `parseBehaviorEvalArgs` 使用严格 `toEqual`，新增 CLI flag 未传时绝不能产 `undefined` 键。

---

## 四、切面 4：中间脚本杠杆、Skill 瘦身与执行态约束（11 个开发 skill + `tools/`）

### 4.1 现行基线与机械手工税
- **6 类仍靠 LLM 徒手执行的确定性动作**：① Backlog 归档搬运 + 相对链改写 + 双边索引 + 失活 research 迁移；② Note 归档 + 第 4 行 `Archived:` + 全仓入链修复 + `notes:seal`；③ `notes:for` 仅支持单路径（缺 `--for-diff`）；④ 已有 [build-client.ts](../../../../tools/dev/build-client.ts) 未挂进 `package.json`，且 [_backlog/methods/bug-fix.md](../../../methods/bug-fix.md)（L30）仍在教手拼漏指纹长命令；⑤ 收尾校验链与六行回执机械字段手抄；⑥ P-E-V Planner 前置参数拼装。
- **11 个 `.agents/skills/` 膨胀实测**（硬帽 `8192B`）：`close-out-definition` 已达 **8,093B（98.8%）**、`test-asset-definition` 7,592B（92.7%）、`agent-note-definition` 6,902B、`pev-verification` 6,820B；单轮变更叠加 40+ 打勾项、8 处重复粘贴 P0 铁律，且渗入特定组件/协议细节。
- **派活与自治缺口**：缺子代理 `kickoff bar 即全部 bar`（禁私加流程）+ `可逆自决 vs 4 类不可逆暂停` 精简契约；缺 Plan/Kickoff 前主控拍 `named data shape`（两套互斥形状择一）；缺「命名原则改变了哪个具体决策」反口号条款；缺新自治循环“先人工陪跑 + transcript 固化校准（Earn Trust）”与“每阶段 stop-the-line 回退权”；`dev-loop` 未接通“陌生域 `runtime/tmp/` 短时 scratch prototype → 丢原型 → 进 Plan Mode”。

### 4.2 动筋骨前硬约束（切面 4）
- **新增脚本必须过 5 道门**：前 8 行写 `// 状态：常驻` + `// 何时跑：...`（`script-triggers`）；跑 `tools/repo/checks-index.ts --write` 更新 `checks/INDEX.generated.md`（`script-index`）；凡进 `package.json` 的新命令必须双向写入 [docs/reference/commands.md](../../../../docs/reference/commands.md)（`command-refs`）——**预警：`commands.md` 当前 `6,159 / 6,272 B`，仅余 113B，必须同步精简旧表说明**；不增新探针文件（守 `MAX_PROBES = 6`），`--for-diff` 扩进既有 `notes-audit-probe.ts`；严守 `face-boundaries.spec.ts` 跨面方向。
- **Skill 瘦身 3 处正文硬断言不可删**：
  - `close-out-definition/SKILL.md` 必留 `vendor/dsh` + 匹配 `/\]\([^)\n]*policy\.md#p0-/` 链接（[vendor-pin.ts:61-70](../../../../checks/gates/vendor-pin.ts#L61-L70)）；
  - `capability-addition-definition/SKILL.md` 必留 `content-charter.md` 链接（[nav-count-claims.ts:18-20](../../../../checks/gates/nav-count-claims.ts#L18-L20)）；
  - `web-window-ops/SKILL.md` 必留 [window-contract.spec.ts:64-97](../../../../tests/tools/window-contract.spec.ts#L64-L97) 锁死的 12 处短语；
  - `test-asset-definition` 与 `company-ui-change-definition` 零正文词句锁，且 `.agents/skills/` **无 `SLACK_FLOOR` 下限**，可自由大幅瘦身。
- **执行态 TSV 唯一合法落点**：`runtime/` 受 [runtime-layout.spec.ts:43-65](../../../../tests/repo/structure/runtime-layout.spec.ts#L43-L65) 封闭九槽 `RUNTIME_SLOTS` 硬闸拦截，代码与文档中出现 `runtime/goals/` 即红；唯一零摩擦落点是 `runtime/reports/eval/` 与 `runtime/reports/goals/`（属于已登记的 `reports` 合法槽，整树 gitignored）。
