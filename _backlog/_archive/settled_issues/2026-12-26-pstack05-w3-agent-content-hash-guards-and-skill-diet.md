---
status: 已结
opened: 2026-12-26
---

# 推敲：智能体三工件内容哈希绑定、零误杀守卫下沉与定向 Skill 瘦身（P1 · 防呈交/双签/裁决后篡改 / 错误码 / 减中间 How）

> 立卡：2026-12-26 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 独立只读子代理（interrogate）盲审两轮修复全部 BLOCKER，终审 `fe1589ab..3b6747ee` 得 `BLOCKER=0`
>
> **结论/去向**：note — 已落于 [2026-12-26-agent-content-hash-binding-and-guard-sinking.md](../../../notes/implemented/architecture/2026-12-26-agent-content-hash-binding-and-guard-sinking.md)
> **来源研究**：[围绕两头 Schema 与验收塑形研究题](../../research/shape-data-and-evals-pstack-05/README.md) · [全仓四切面实证基线](../../research/shape-data-and-evals-pstack-05/2026-12-26-repo-baseline-and-impact-audit.md) · [Owner 自我质询与验证计划](../../research/shape-data-and-evals-pstack-05/2026-12-26-owner-interrogation-and-verification-plan.md)
> **兄弟卡**：[W1 传统软件左头止血（P0·已结）](./2026-12-26-pstack05-w1-left-end-schema-and-write-safety.md) · [W2 右头 Eval 假证止血与双编辑清理（P0/P1·已结）](./2026-12-26-pstack05-w2-right-end-eval-integrity-and-double-edit.md) · [W4 维护脚本杠杆与 Skill 反官僚瘦身（P2）](../../issues/2026-12-26-pstack05-w4-maintenance-levers-and-skill-debloating.md)

**问题与期望结果：** 对比 `05-shape-data-and-evals` 的智能体左头契约，本仓在公司角色运行面存在三处结构性不对称：① **内容身份绑定缺口**——只有 `verdict-r<N>.md` 绑定自身 `body-sha256`，被评产物、`presented-ledger`（只记路径布尔位）、`signoffs/<role>.md`（只记路径与摘要）均未绑定内容哈希，无法机械发现裁决/呈交/双签后篡改；② **自定义工具缺机读错误码**——`quality_loop_verdict_hash` 与 `cultivation_propose` 把多类失败压进双语自然语言 `note`；③ **纸面硬闸空转 + 中间 How 散文膨胀**——CEO 两份 skill 合计 23.7KB / 105 处加粗 / 59 次 MUST / 17 处事故考古注记，[content/templates/meta.md](../../../packages/company-pack/content/templates/meta.md)（L10-L16）仍在教无 `tool-bash` 的模型跑 `grep -c "to-fill"`，[delegation-policy/SKILL.md](../../../packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md)（L36）仍写旧版 `session id` 寻址，而 `prd-gate` 与 `compliance-guards` 尚未承接可 100% 零误杀机械拦截的 `to-fill`、`quality-loop` 裁决/blocker、`wait_agent <= 180s` 与 `quality_loop` `method:`。期望结果：补齐三工件向后兼容内容哈希绑定与工具 `errorCode`，将零误杀机械守卫下沉至 Host，并定向瘦身对应过时/考古 How 散文。
**当前情况：** Slice W3-S1 至 W3-S3 及两轮盲审修复（`379ef2a5`、`412b41aa`、`bd3c874a`、`9a9b796e`、`3b6747ee`）全部落地并经独立只读盲审终审得 `BLOCKER=0`；W3-S3 零改动判断语义与 frontmatter `description`，W3-S4 活跑未触发。
**未决问题：** 无。
**下一步：** 已关闭归档。

## 范围与排除项

- **范围内（3 个必做切片 + 1 个条件触发活跑切片）**：
  1. **Slice W3-S1 · 三工件向后兼容内容哈希绑定 + 工具 `errorCode`**：
     - `presented-ledger`：在 `PresentedLedger`（复用 W1 无环 `presented-schema`）增可选 `finalSha256?: Readonly<Record<string, string>>`，在 `stateFromRecord` 与 `mergePresented` 显式透传并走 null-prototype 克隆（防 `BUG-1065`）；旧盘无该字段视为历史免验、不报 `corrupt`；`present` 记账时同步落盘目标文件 sha256；
     - `signoffs/<role>.md`：[signoff.ts](../../../packages/company-pack/src/lib/accounting/signoff.ts#L311-L338) `renderSignoffRecord` 与 [signoff-tool.ts](../../../packages/company-pack/src/host/commands/signoff-tool.ts#L386-L393) 增可选 `artifactSha256`：仅当提供 `deliverableSlug` 且草案/目标文件已存在时计算并输出 `- artifactSha256: <hex>`，缺省或未落稿时**不阻断签批且逐字节兼容旧格式**；
     - `verdict-r<N>.md`：同步更新三份受 `tests/tools/quality-loop.spec.ts` parity 强守的孪生解析器（[verdict-hash.ts](../../../packages/company-pack/src/lib/docs/verdict-hash.ts)、[tools/lib/company/quality-loop.ts](../../../tools/lib/company/quality-loop.ts)、[verdict-hash.mjs](../../../packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs)）及 [verdict-hash-tool.ts](../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts)，支持可选 `artifact-sha256` 头字段与产物一致性校验（旧 verdict 缺该字段豁免）；
     - 为 [verdict-hash-tool.ts](../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts#L116-L127) 与 [cultivation.ts](../../../packages/company-pack/src/host/cultivation/cultivation.ts#L1544-L1640)（`cultivation_propose`）的输出 JSON schema 增稳定机读 `errorCode` 枚举（不移除 `note` 保持向后兼容）。
  2. **Slice W3-S2 · 零冲突机械守卫下沉（`prd-gate` + `compliance-guards`）**：
     - [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts#L242-L627)：① 在 `numbering` 早退**之前**拦截 `meta.md` 残留 `to-fill` 或 `<lowercase-...>` 模板占位符（**绝不强检全量业务必填字段**，确保 25+ 既有 `prd-gate.spec.ts`、`cases.json` 6 题及已封存 `snapshots/replay/company-vp-eng-prd-gate` 100% 零冲突）；② 仅当 `deliverables/<slug>/quality-loop/` 存在 `verdict-r*.md` 时，校验 `body-sha256`、可选 `artifact-sha256` 一致性及无未处置 `blocker`（扩展 `PrdGateDeps` 保持同步单调与 `usesRealReader` 兼容）；
     - [compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts#L581-L778)：① 拦截 `wait_agent` `typeof args.timeout_ms === 'number' && args.timeout_ms > 180_000` 并提示上限 180s；② 拦截 `quality_loop_produce`/`quality_loop_verify` 缺 `method: <pack>@<version>`（**严格排在冒名公司职能校验之后**，防炸 `compliance-guards.spec.ts:1669-1670`）及同父会话已有活跃 producer 时并发调用 `quality_loop_verify`（经可注入活跃快照保持 keyless 可测）。
  3. **Slice W3-S3 · 定向 Skill 瘦身与脆弱措辞锁清理**：
     - 删除 [content/templates/meta.md](../../../packages/company-pack/content/templates/meta.md)（L10-L14）失效的 `grep -c "to-fill"` 与 G1–G4 过程散文（已由 W3-S2 `prd-gate` 接管，且零测试锁死）；
     - 修正 [delegation-policy/SKILL.md](../../../packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md)（L36）过时的 `session id` 寻址为现行 `agent name` 契约；
     - 剥离 [assembling-the-team/SKILL.md](../../../packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md) 与 [chairing-staff-meeting/SKILL.md](../../../packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md) 中的 17 处历史事故考古注记（日期/BUG号/反例名）与已被 W3-S2 守卫接管的 `wait_agent` 超时机械段；**严禁改动任何 `SKILL.md` 的 frontmatter `description`**（保护已封存的 `snapshots/replay/company-handbook-smoke`）；
     - 同步把 [presets.spec.ts](../../../tests/presets/presets.spec.ts#L448-L449) 等已被代码守卫接管的脆弱英文措辞锁迁移为守卫行为断言，严格保留全部 🔒 单源与安全红线断言（`productType: <id>`、`deliveryMode`、禁枚举/禁方法名/禁 `notes/`）。
  4. **Slice W3-S4 · 条件触发的人工在场窄活跑复核**：
     - 仅当 W3-S3 改动了 CEO 组队/主持判断句（超过纯事故注记删除与已下沉规则替换）时，按 [preset-change-definition](../../../.agents/skills/preset-change-definition/SKILL.md) 在人工在场预算下跑 `behavior-eval.entry.ts` 受影响子集（`--repeat 3`）核验零退化。
- **排除项**：
  - **砍掉** `prd-gate.ts` 强检 `meta.md` 全量业务必填字段（防炸 25+ 既有用例与封存 replay）；
  - **砍掉** `compliance-guards.ts` 用正则扫 `prompt` 强拦 `drafts/ceo.md` 先行（防误杀已有交付物复审与引用历史旧交付物作参考）；
  - **砍掉** 新建 `company_motion_meta` / `quality_loop_record` 两个新产品工具（防工具面与 token 膨胀）；
  - 不改 `vendor/dsh/`（§P0），不新增第 59 道门禁（§P2），不在 `presets/` 或 `content/` 写入公司名、政策数字、具体方法包名或 `notes/` 路径（[content-charter.md](../../../docs/contracts/content-charter.md)）。

## 已知与未决

- **历史 ADR 与否决边界核对**：已核对 [presets.md](../../../docs/contracts/presets.md)、[delegation.md](../../../docs/contracts/delegation.md)、[content-charter.md](../../../docs/contracts/content-charter.md)、[quality-loop.md](../../../docs/guides/quality-loop.md)、[2026-12-14 compliance-guard Note](../../../notes/implemented/architecture/2026-12-14-compliance-guard-tool-call-coverage.md)、[2026-12-14 deliverables-authority Note](../../../notes/implemented/architecture/2026-12-14-deliverables-authority-and-present-gate.md)、[2026-12-19 signoff-record Note](../../../notes/implemented/architecture/2026-12-19-signoff-record-file.md) 与 `notes/rejected/`（尤其不让运行时自改技能、不建额外 worker workflow profile）。
- **已查实 5 处高危碰撞点**：① `presented-domain.ts` `stateFromRecord` 与 `mergePresented` 均为显式白名单构造，漏传会静默丢 `finalSha256`；② `verdict-r<N>.md` 有三份受 parity 单测强守的解析孪生；③ `compliance-guards.spec.ts:1669-1670` 用 `{ name: 'cmo' }` 测冒名，`method:` 检查必排其后；④ `snapshots/replay/company-handbook-smoke` 逐字锁定 `SKILL.md` `description`；⑤ `tests/tools/quality-loop.spec.ts:419` 正向断言 `quality-loop/SKILL.md` 含 `'tail -n +2 file | shasum'`，如动该句须同步更新该脆弱锁。

## 方案与取舍

- **为什么强化既有工具与 `tools.guard()`，而不是新建两把新记账工具？** 新增产品工具会直接增加 6 位高管的常驻工具 schema token 与 `tool-diet`/replay/单测维护面；先把三工件内容哈希、错误码和零误杀守卫焊在既有入口上，成本最低、确定性最高。
- **为什么先下沉代码守卫、再删对应 skill 散文？** 避免出现“文案先删了、代码还没接住”的安全真空窗口；每条被删除的机械散文都必须先有对应的红→绿守卫单测在盘上托底。

## 事实与读者

- 事实（新增/修改）：`presented-ledger` 可选 `finalSha256`、`signoffs/<role>.md` 可选 `artifactSha256`、`verdict-r<N>.md` 可选 `artifact-sha256`、两把自定义工具 `errorCode`、`prd-gate` 占位符与 `quality-loop` 校验、`compliance-guards` `wait_agent`/`quality_loop` 守卫、瘦身后的模板与 CEO skills。
- 唯一入口：`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/lib/docs/verdict-hash.ts`、`packages/company-pack/src/host/commands/prd-gate.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`。
- 读载体 / 写载体：Host 运行时工具链、离线 `quality-loop` 审计器、CEO/VP 会话与 `tests/presets/`、`snapshots/replay/`。
- 环境坏法：呈交/双签/裁决后文件被静默篡改、旧盘缺可选哈希字段升级兼容、未填 `to-fill` 占位符误呈交、`wait_agent` 20 分钟长等卡死会话、并发 `produce`+`verify` 竞态读到半成品。

## 抽象度

- **换公司要改吗？** → **不会**。内容哈希绑定、错误码、`to-fill` 占位符拦截、`wait_agent <= 180s`、`quality-loop` 串行与 `method:` 校验全为通用治理机制，零公司名、零行业词、零业务数字硬编码。
- **换产品类型要改吗？** → **不会**。不硬编码任何 `productType` id 或 `deliveryMode` 分支逻辑，所有产品类型校验仍由 `product-types/` 唯一源驱动。
- **换做法要改吗？** → **不会**。`quality_loop` 只校验显式声明了 `method: <pack>@<version>` 及裁决头哈希/blocker 结构，不绑定具体方法包名（如 `requirements-trace` / `api-contract`）。
- **只有机制本身变才改吗？** → **是**。仅当呈现/双签/质量环/委派协议本身演进时才改动对应代码与模板。
- **第二消费者**：三工件哈希与错误码同时被 Host 运行时门禁（`prd-gate`）、Client 治理视图/账本导出、以及离线审计与行为评测（`tools/lib/company/quality-loop.ts`、`behavior-eval`）多方消费；`meta.md` 占位符与 `wait_agent` 守卫覆盖全部 6 位高管与 support 角色。
- **搬家成本**：内容哈希格式与工具 `errorCode` 一旦写入用户磁盘 `.dsh-company/` 搬家成本高 ⇒ 第一天设计为向后兼容的可选字段与稳定枚举；skill 正文属低成本可演化文案，只保留通用原则，剥离历史事故注记。

## 动筋骨执行流程与分层测试计划

1. **开工前基线与依赖确认**：
   - 建议在 W1-S1（无环 `presented-schema.ts` 落成）后推进 W3-S1；开工前跑 `pnpm test -- tests/presets/ tests/host/commands/prd-gate.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/tools/quality-loop.spec.ts && npx tsx checks/lanes/replay.e2e.ts` 确认零基线红灯。
2. **逐切片红→绿施工律（严格遵守 [preset-change-definition](../../../.agents/skills/preset-change-definition/SKILL.md)）**：
   - **W3-S1（三工件哈希 + 错误码）**：先写 4 组必红测（呈交后改 `final.md` 检出漂移 + 旧账本无字段兼容；签批带/不带 `deliverableSlug` 输出对比；三方孪生 `artifact-sha256` parity + 改产物不匹配；工具失败稳定 `errorCode`），实现至绿；跑 `pnpm test -- tests/host/ledger/ tests/host/commands/signoff-file.spec.ts tests/lib/accounting/signoff.spec.ts tests/tools/quality-loop.spec.ts tests/host/cultivation/`。
   - **W3-S2（零冲突守卫下沉）**：先写 4 组必红测（`meta.md` 含 `to-fill` 被 `prd-gate` 拒；损坏/含 blocker 的 `quality-loop/verdict-r1.md` 被 `prd-gate` 拒；`wait_agent({ timeout_ms: 600000 })` 被拒；合法角色调 `quality_loop_produce` 缺 `method:` 或并发 `verify` 被拒），实现至绿后**立刻跑 `npx tsx checks/lanes/replay.e2e.ts` 与全量 `prd-gate.spec.ts`/`compliance-guards.spec.ts`** 证明零误杀与零 replay 漂移。
   - **W3-S3（定向瘦身）**：先用 `git diff` 核对**零改动任何 `SKILL.md` frontmatter `description`**；按清单删 `meta.md` 失效 `grep -c`、修 `delegation-policy` 旧 `session id`、删 CEO skill 17 处事故注记与已下沉 `wait_agent` 段，同步将对应脆弱措辞锁升级为守卫断言；跑 `pnpm test -- tests/presets/ tests/content/ && pnpm verify && source tools/dev/env.sh && npx tsx checks/lanes/preset.entry.ts && npx tsx checks/lanes/replay.e2e.ts`。
   - **W3-S4（条件活跑）**：如触动 CEO 组队/主持判断句，经用户确认预算后在人工在场跑受影响子集 `--repeat 3` 与基线对比（`Rc=1, Mb=0`、零雷区、无核心红线 NFR）。
3. **收口验证与独立盲审（§P5）**：
   - 全跑 `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet` + `preset.entry.ts` + `replay.e2e.ts` + `behavior-eval.entry.ts --preflight-only`；
   - 派无历史上下文只读独立子代理跑 `interrogate` 实跑破壁盲审（重点核查三方 parity、旧盘缺可选字段兼容性、frontmatter `description` 零改动与 `content-single-home` 零泄漏），至 `BLOCKER = 0`。
4. **Stop-the-Line 拉停条件**：
   - `company-vp-eng-prd-gate` 或 `company-handbook-smoke` 任一封存 replay 出现非预期差异、`compliance-guards.spec.ts` 冒名用例转红、或 `preset.entry.ts` 真挂载告警 → 立即停手定位，严禁修改封存快照凑绿。

## 验收标准

| 面 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| 三工件哈希绑定与 `errorCode` | `pnpm test -- tests/host/ledger/ tests/host/commands/signoff-file.spec.ts tests/lib/accounting/signoff.spec.ts tests/tools/quality-loop.spec.ts tests/host/cultivation/` | `presented-ledger` 可选 `finalSha256` 全链路透传且兼容旧盘；`signoffs/<role>.md` 可选 `artifactSha256` 无 slug 逐字节不变；`verdict-r<N>.md` 三方孪生 parity 与 `artifact-sha256` 校验全绿；工具失败返回稳定 `errorCode` | 旧盘报 `corrupt`、哈希字段合并丢失、三方 parity 不一致或无 `errorCode` → 红 |
| 零误杀守卫下沉 | `pnpm test -- tests/host/commands/prd-gate.spec.ts tests/host/delegation/compliance-guards.spec.ts && pnpm exec tsx checks/lanes/replay.e2e.ts` | `to-fill`、`quality-loop` 损坏/blocker、`wait_agent > 180s`、`quality_loop` 缺 `method:`/并发 `verify` 均被拦截；既有 25+ `prd-gate` 用例、冒名校验与全部 5 条 replay 100% 绿 | 任一新守卫漏拦、误杀既有极简 `meta.md`/冒名用例或破坏封存 replay → 红 |
| 定向瘦身与真挂载 | `pnpm test -- tests/presets/ tests/content/ && pnpm verify && source tools/dev/env.sh && pnpm exec tsx checks/lanes/preset.entry.ts` | `meta.md` 零 `grep -c`；`delegation-policy` 零旧 `session id`；CEO skills 事故注记清理且 frontmatter `description` 零改动；`content-single-home` / `handbook-budget` / `preset.entry` 全绿 | `description` 漂移、真挂载失败或违反内容宪章 → 红 |
| 全仓门禁与行为预检 | `pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --preflight-only` | 58/58 门、全量单测、覆盖率棘轮与 20 题离线 preflight 全绿（若 W3-S4 触发，另附人工在场 `--repeat 3` 零退化记录） | 任意门禁/覆盖率/preflight 红或活跑出现核心红线 NFR → 红 |

## 落地证据

- **改了哪些系统面（路径）**：
  - W3-S1（`379ef2a5`）：`packages/company-pack/src/host/ledger/{presented-schema,presented-ledger}.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/host/commands/{signoff-tool,verdict-hash-tool}.ts`、`packages/company-pack/src/lib/docs/verdict-hash.ts`、`packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`、`tools/lib/company/quality-loop.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
  - W3-S2（`412b41aa`、`9a9b796e`、`3b6747ee`）：`packages/company-pack/src/host/commands/prd-gate.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`、`tests/host/commands/{prd-gate,verdict-hash-tool}.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`、`tests/host/ledger/presented-domain.spec.ts`、`tests/tools/quality-loop.spec.ts`
  - W3-S3（`bd3c874a`）：`packages/company-pack/content/templates/meta.md`、`packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md`、`packages/company-pack/presets/ceo/skills/{assembling-the-team,chairing-staff-meeting}/SKILL.md`、`tests/presets/presets.spec.ts`
- **实跑命令与结果**：
  - `pnpm exec tsx tools/dev/build-client.ts && pnpm typecheck && pnpm lint && pnpm dup && pnpm verify && pnpm notes:audit --strict` → ALL PASS（58/58 门绿，`company-static-audit` 0 violations，`jscpd` 0 clones）
  - `pnpm test:checks && pnpm coverage:ratchet` → PASS（31/31 check tests、459 文件 / 5021 单测全绿，零覆盖率倒退）
  - `pnpm exec tsx checks/lanes/behavior-eval.entry.ts --preflight-only` → PREFLIGHT PASS（20 cases verified）
  - `source tools/dev/env.sh && pnpm smoke:surface` → ALL PASS（`client-load` + `preset` 11/11 + S1/S2/S3 + `replay` 5/5 零 tool-schema/system-prompt diff）
  - 独立只读子代理（`interrogate`）两轮盲审修复全部 6 条 BLOCKER（多轮 `artifact-sha256`、`artifact=` 逃逸、缺产物 fail-open、`agent/created` 早于 `resident.set` 的 `rootOf` 时序、单轮串行 `step/end` 释放、显式目标缺失不回退 `final.md`），第三轮独立盲审 `fe1589ab..3b6747ee` 确认 **`BLOCKER: 0`**。

## 关闭条件

Slice W3-S1 至 W3-S3（及条件触发时的 W3-S4）全部独立提交、经无历史上下文只读独立子代理 `interrogate` 盲审至 `BLOCKER = 0`，上表命令与真挂载/回放实跑全绿并在 `notes/implemented/architecture/` 落成带 `Owns`/`Pin` 的决定 Note 后，翻 `可关闭：是` 同变更归档进 `_archive/settled_issues/`。
