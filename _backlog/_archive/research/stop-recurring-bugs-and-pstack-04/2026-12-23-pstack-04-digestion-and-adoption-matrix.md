---
topic: pstack FAQ 04 深度消化与 ai_dsh_company 适配/改造/否决矩阵
intent: 逐项拆解 pstack/_faq_on_digested/04_stop-recurring-agentic-bugs 及其 11 个上游原生技能，对照本仓真实架构、6 份 notes/rejected 护栏与 7 轮 bug hunt 证据，给出分层借鉴矩阵、《规则↔强制器对照表》现状快照与下一阶段 risk issue 候选拆解
---

# pstack FAQ 04 深度消化与本仓适配 / 改造 / 否决矩阵

> 配合阅读：[7 轮 Bug Hunt 与 8 波历史防线取证](2026-12-23-historical-defenses-and-bug-hunt-forensics.md)。所有外部引用均以仓外相对路径标注，不写入本机绝对 home 路径。

## 1. 源材料溯源与核心思想提纯（一次来源核对）

本调研逐篇精读了 `pstack/_faq_on_digested/04_stop-recurring-agentic-bugs/{question,answer}.md` 及其引用的 11 个上游原生技能与手册：

- `pstack/skills/correct/SKILL.md`、`pstack/skills/no-prose/SKILL.md`、`pstack/skills/interrogate/SKILL.md`、`pstack/skills/create-verification-skill/SKILL.md`、`pstack/skills/reflect/SKILL.md`
- `pstack/skills/principle-attack-the-premise/SKILL.md`、`pstack/skills/principle-redesign-from-first-principles/SKILL.md`、`pstack/skills/principle-fix-root-causes/SKILL.md`、`pstack/skills/principle-encode-lessons-in-structure/SKILL.md`、`pstack/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md`
- `pstack/skills/poteto-mode/playbooks/eval.md` 与 `pstack/_handbook_for_agent_engineering/02_hardcore/manual/environment.md`

### 1.1 最切中本仓病灶的 4 条核心思想

1. **短视 Agent 仓库设计公理（`correct`）**：假设未来每个贡献者只看当前打开的文件、抄离它最近的例子、走最短能编译通过的路径——所以「留着旧双轨代码」「永久白名单」「指错替代路径的报错」都会持续制造新 bug。
2. **确定性（L1–L3）vs 概率性（L4）硬双轨切分**：禁止把周边传统代码 bug 和 LLM 概率漂移混在一锅反省；本仓 R2–R7 实证 `100%` 命中确定性轨道，而 L4 休眠失明，切分能立刻纠偏治理资源投向。
3. **L1→L5 自上而下强制自证降级 + 二次熔断打前提 + 一波删旧路**：专治 AI 出于保守本能躲回 L5 写散文提醒、以及在歪地基上反复糊第 3 个补丁。
4. **实跑破壁验收（`interrogate`）+ 《规则 ↔ 强制器对照表》+ `no-prose` 减法**：专治修复批自审回咬（对照 R6 B8–B11 vs R7 全盲审）与规则墙腐烂（对照本仓 158 KB 治理散文）。

### 1.2 上游自己点明的 3 个边界（`environment.md §6.5`）

- 散文减法依赖模型能力不回退；切到更弱/更便宜模型时缺脚手架会掉线。
- 三臂盲测消融很贵（3 臂 × 3 重复 + 异厂商盲评），只适合裁撤高成本常驻根规则或核心 skill。
- 共享验证技能若无明确 owner 和维护环，会迅速腐烂反噬。

---

## 2. 逐项借鉴矩阵：直接引入 / 深度适配 / 明确否决

### 2.1 Tier A · 高杠杆直接借鉴（填补本仓核心空白）

| 机制（来源） | 对应本仓真痛点 | 具体落点思路 |
|---|---|---|
| 双轨切分（FAQ 04 §二） | `tools/lib/repo/escape-ledger.ts` 误将确定性 TS 代码桶进失败类 13 | 拆分失败类 13（确定性守卫/解析代码 vs 概率性模型行为），让逃逸率报表真实反映 L1–L3 vs L4 |
| 一波迁清删旧路 + 2-strike 熔断打前提（`migrate-callers-then-delete-legacy-apis` + `attack-the-premise` + `redesign-from-first-principles`） | `structural-debt-top` 长期滞留（`cultivation.ts` 17 波、`company-hq.tsx` 10 波）、233 处旧兼容、三轮修复乒乓 | 明确触发门槛：当模块/不变量达 ≥2 波次或出现修复回咬时，覆盖 `_backlog/methods/bug-fix.md` §3.8 保守止血惯性，先写隐含前提与证伪观测，再规划 L1 边界重切与删旧路 |
| 三锁到期豁免 + 清空棘轮松弛（`correct`） | 零到期日机制；`baselineSurplus: 2` 未启用 `--strict-surplus`；`debt-ceiling.spec.ts` `testAsNever` 留 `+123` 松弛；138 处 `intentional-fallback:` 零审计 | 在 `checks/audit/oxlint-check.ts` 评估开启 `--strict-surplus`；收紧 `tests/repo/budget/debt-ceiling.spec.ts` 松弛；为临时豁免设计 `原因 + 到期日/里程碑 + 责任人` 三锁机制 |
| 既有 `company-static-audit.ts` 扩 4 组 AST 规则 + 修指路报错（`correct` L2，零新增 gate） | 原型链 15 卡（R5–R7）、软链/TOCTOU 22 卡、`src/` 44 文件裸 `.dsh-company` 与手写正则、8 处 `src/` `as never`；`R5:raw-slot-register` 报旧路径 | ① 禁普通对象动态 `in`/下标/`Object.assign` 及 `z.record` 存用户路径键；② 禁未走安全原语的 `copyFileSync`/`appendFileSync`/`unlinkSync`/`symlinkSync`/`chmodSync`；③ 将禁裸 `.dsh-company` 与禁手写 frontmatter 正则扩至 `packages/company-pack/src/`；④ 封死 `src/` 全量 `as never` 并修正 `R5:raw-slot-register`（现住 `packages/company-pack/src/client/contract/company-slot-register.ts`）与 `R3` 替代指引 |
| 不可跳过 + 实跑破壁盲审（`interrogate`） | R6 B8–B11 跳过盲审直接产出 R7 12 张回归/遗漏卡；R7 全盲审拦下 37 blocker | 将修复批与门禁批独立盲审升为硬要求；允许无历史上下文的对抗子代理跑临时只读复现（禁改仓），只认实跑命令+输出，`no verified findings` 合法，过滤风格废话 |
| 《规则 ↔ 强制器对照表》+ `no-prose` 步骤 1–2 | 158 KB 治理散文墙与「规则已写却反复失血」 | 建立精简对照表（不建平行 ADR 索引）；编码生效后立刻删掉旁边重复提醒的旧散文 |

### 2.2 Tier B · 已有强底座、需按本仓特征深度适配

| 机制（来源） | 本仓已有底座 | 真正缺口 / 深度适配动作 |
|---|---|---|
| L3 真实驱动与 Feature Map（`create-verification-skill`） | 已有 `web-window-ops`、`ui-scene`、`client-load`、`preset`、`release`、`replay`、`host-world-matrix` | 不重造脚手架，补齐 R5–R7 暴露的四块短板：① `vendor/dsh` 差分对拍（`sessionStoreKey`/`projectKey` 等）；② S4 真实软链卷备份往返烟测；③ 58 门反常变异元探针（RE-51 Gate 05）；④ 高复发解析器与协作状态机 PBT，并补齐清理后断言证据完好 |
| L4 盲测行为评测（`playbooks/eval.md`） | 数学底盘更强：无偏 `pass@k`/`pass^k`、`Rc/Mb`、Minefield DAG、条件 NFR、Youden J | 补 5 条卫生：① 净化 `tools/drivers/sdk-eval-driver.ts` 与 `snapshots/corpora/company-behavior-cases/cases.json` 考场词；② 修复 `2026-12-04` `0/3` 误伤的 `Mb`（`.playwright-mcp/` 与常规兄弟稿）和 `two-artifact-shortcut`，在 `.github/workflows/drift-eval.yml` 接通 `--baseline`；③ 加负向控制任务与 held-out 切分；④ 审计原始 transcript 是否真实读取规则；⑤ 仅在主观/消融场景引入异厂商盲评 + 正反 A/B 互换 |
| `no-prose` 步骤 3 三臂盲测消融 | `docs/policy.md` §P2.3 已确立规则代谢原则 | 受 `docs/policy.md` §P3 预算约束，仅在根 `AGENTS.md` 或升 pin / 换模型裁剪 `presets/` 拐杖时按需启动，不用于两行小规则 |
| 58 门结构预算再平衡 | `checks/gates/gate-wiring.ts`（`MAX_GATES = 58`） | 在不破封顶前提下，评估合并低 ROI 簿记门禁以降低维护噪声（留作 issue 讨论项，不默认拆改） |

### 2.3 Tier C · 明确否决 / 不照搬（严守 `notes/rejected/` 与 `docs/policy.md`）

| 外部提议 / 陷阱 | 否决依据（仓内活护栏） |
|---|---|
| 把 AST diff-mutation 塞进 `pre-push` 或把归档回退必红作头号抓手 | [rejected Note](../../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)：遗漏型缺陷无法被变异，且破坏秒级 `pre-push` |
| 把《规则 ↔ 强制器表》做成中心化 ADR / Note 索引或平行目录 | [rejected Note](../../../../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md)：禁平行 ADR 目录与手工决策账本 |
| 用 `reflect` 自动修改公司运行时 `presets/` / `methods/` | [rejected Note](../../../../notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md)：`reflect` 仅限人批改 `.agents/skills/` 开发技能 |
| 引入账号权限层 / Redis 锁 / `worker-workflow` 角色 | 分别受 `notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md`、`notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md`、`notes/rejected/feature/2026-11-09-worker-workflow-profile.md` 禁止 |
| 修改 `vendor/dsh/` 以配合测试/评测/解析 | `docs/policy.md` §P0 绝对零字节铁律 |
| 无墙钟/轮次上限的长跑消融或无人值守多代理互审 | `docs/policy.md` §P3 自动化轻任务硬上限 |
| 不分大小一律做大重构 | 仅在 ≥2 波次或 2-strike 回咬时压过 `_backlog/methods/bug-fix.md` §3.8 触发 L1 边界重切；单次偶发 bug 仍做最小修复 |

---

## 3. 本仓《规则 ↔ 强制器对照表》现状快照（原型诊断）

| 规则（人话） | 轨道 | 当前强制手段（L1–L4 / 无） | 近 7 轮实证状态 | 建议升维去向 |
|---|---|---|---|---|
| `vendor/dsh/` 受控内容零字节改动 | 确定性 | L2 `pre-commit` + `vendor-pin` / `vendor-clean` | 稳固（0 违规） | 保持 |
| 禁 `as any`、`silentCatch`、`silentPromiseCatch` | 确定性 | L2 `oxlint` + `company-static-audit` R4（锁 0） | 稳固 | 保持；评估收窄 `intentional-fallback:` |
| 禁 `ctx.inject` 内子 fiber 逃逸（`scoped-inject-escape`） | 确定性 | L2 `company-static-audit` R5 | 稳固 | 保持 |
| 禁 `src/` 中任意 `x as never` | 确定性 | 部分（R3 只禁 `null/undefined as never`） | 存量 8 处逃逸 | L2 封死全量 `as never` |
| 禁普通对象动态 `in`/下标/`Object.assign`、`z.record` 存路径键 | 确定性 | **无** | **R5–R7 连发 15 卡（含 P0 `BUG-1064`）** | L2 新增 AST 规则 + 共享安全字典原语 |
| `src/host/**` 文件 I/O 必走 `host/fs/` 安全原语（含拒软链/TOCTOU） | 确定性 | 部分（`hostDirectFsAllowlist` 永久豁免 31 文件） | **R3–R7 连发 22 软链/TOCTOU（含 P0 `BUG-1063/1077`）** | L2 禁裸变异调用 + L1 逐批迁空 31 文件 |
| 禁 `src/` 裸 `.dsh-company` 与手写 frontmatter/Markdown 正则 | 确定性 | **无**（门禁只管 `checks/` 与 `tools/`） | **44 文件裸字面量 + 18 卡双解析分裂（含 `BUG-1110`）** | L2 扩至 `src/` + L1 统一原语 |
| 历史豁免与棘轮只降不升、不得留永久烂洞 | 确定性 | 弱（零到期日；`--strict-surplus` 未开；`debt-ceiling` `+123` 松弛） | 债务长期横盘 | L2 开 `--strict-surplus` + 收紧松弛 + 三锁到期 |
| 14 天内同模块/不变量二次复发禁打第 3 个补丁 | 确定性 | **无**（仅 `docs/guides/dev-loop.md` 散文） | `cultivation.ts` 17 波、`company-hq.tsx` 10 波 | 流程硬闸 + L1 边界重切 |
| 修复批/门禁批归档前必经独立盲审（实跑破壁） | 确定性 | **无**（仅 `docs/policy.md` §P5 散文） | **R6 漏审 4 批爆 12 卡；R7 全审拦 37 blocker** | 流程不可跳过 + 升为实跑破壁（`interrogate`） |
| 58 道门禁与审计脚本自身必须 fail-closed | 确定性 | 局部（仅 R6 锤了 5 个安全门禁） | **R7 检出 4 个门禁级 P0（`BUG-1111..1114`）** | L3 门禁反常变异元探针 |
| 与 `vendor/dsh` 行为一致且真实产物布局端到端可往返 | 确定性 | 弱（假桩锁错、纯文件 mock 归档） | **R7 检出 P0 `BUG-1123`（S4 必败）与 `BUG-1124`** | L3 差分对拍 + 真实卷往返 smoke |
| UI 垂直小切片 ≤15 文件 / ≤+800 LOC | 确定性 | **无**（仅 `docs/guides/dev-loop.md` 与 skill 散文） | 未阻断 | 视需要挂轻量 warn/检核，否则从散文裁剪 |
| 产品 Agent 概率性行为无退化且盲测无考场污染 | 概率性 | **休眠**（Dec 4 `0/3` 失败、考场词污染、`drift-eval.yml` 未接 `--baseline`） | 失明（0% 发现不代表 0 缺陷） | L4 去污染 + 修 oracle + 重跑活基线 |

---

## 4. 面向下一步 Risk Issue 的候选拆解与待拍板权衡点

> 以下仅为后续开 `_backlog/issues/` 时的候选切法，**本轮尚未立卡，也不授予任何实施权限**。

### 4.1 四个正交候选工作流（按 ROI 与风险排序）

1. **方向 A · L2 静态防线与棘轮止漏（最快见效、秒级拦截，0 新增 gate）**
   - 在 `checks/lib/company-static-audit.ts` 补 4 组高杀伤 AST 规则（原型链、裸 FS 变异、`src/` 裸 `.dsh-company`/手写 frontmatter、全量 `as never`）；
   - 开启 `--strict-surplus`，收紧 `tests/repo/budget/debt-ceiling.spec.ts` 松弛，建立三锁到期豁免与 `intentional-fallback:` 窄错误码审计；
   - 修正 `R5:raw-slot-register` 过期路径提示与 `R3` 替代指引；修正 `tools/lib/repo/escape-ledger.ts` 失败类 13 误归因。
2. **方向 B · 流程反顾忌闭环（封堵修复回咬与多波打地鼠）**
   - 将修复批与门禁批独立盲审升为不可跳过 + 升级为实跑破壁（`interrogate`）；
   - 将「2-strike 熔断打前提」接入 `checks/audit/escape-rate-audit.ts` 与 `_backlog/methods/bug-fix.md`（区分单点最小修复 vs ≥2 波热区强制 L1 重切）；
   - 落地精简版《规则 ↔ 强制器对照表》并做一轮外科手术式 `no-prose` 步骤 1–2（删掉已被代码锁死的重复散文）。
3. **方向 C · L1 热区拆深与旧双轨清零（根治 Top 结构债，需分批控风险）**
   - 首批攻坚：`hostDirectFsAllowlist` 31 文件归零、`src/` 重复契约/双解析统一（`DeliverablesCatalog`、`compliance-guards`、`prd-check`、`bootstrap`、`company-identity`）；
   - 后续分批：`packages/company-pack/src/host/cultivation/cultivation.ts`（17 波）与 `packages/company-pack/src/client/ux/company-hq.tsx`（10 波）拆状态机与边界，清理 233 处旧兼容分支。
4. **方向 D · L3 反模拟漂移/门禁元探针 + L4 盲测评测复活（补齐真入口与概率轨道盲区）**
   - L3：固化 `vendor/dsh` 差分对拍、S4 真实软链卷备份往返、58 门反常变异元探针与协作/解析器 PBT；
   - L4：净化 `tools/drivers/sdk-eval-driver.ts` 与 `snapshots/corpora/company-behavior-cases/cases.json` 考场词、修复 Dec 4 `Mb` / `two-artifact-shortcut` 缺陷、增负向控制与 `--baseline`，跑通一轮 DSH `0.3.0-rc.4` 活基线。

### 4.2 开 Risk Issue 前待用户拍板的 4 个权衡点

1. **建卡粒度**：开 1 张总纲 Risk Issue 统管 A–D（分切片落地），还是拆成 2–3 张可独立关闭的 Issue（例如：① 确定性防漏 A+B+D 的 L3；② L1 热区拆深与清旧路 C；③ L4 盲测评测复活 D 的 L4）？
2. **旧兼容与白名单清零尺度**：对于 `presented-ledger` 0.3.10 兼容、`prd-check` 旧 `json-ledger`、`cultivation-storage` `.legacy/` 与 31 个 `hostDirectFsAllowlist`，是否按「无外部兼容契约即一波删清、有外部契约挂三锁到期日」动刀？
3. **58 门与 158 KB 治理散文减法**：是否在本次 issue 中同步做一轮「簿记门禁/重复散文减法（`no-prose` 步骤 1–2）」，还是先聚焦代码防线与破壁盲审、减法单独立项？
4. **实跑破壁与 L4 评测预算口径**：修复批 `interrogate` 实跑破壁默认单模型干净子代理还是异厂商跨模型？L4 复活是否先修好 oracle + 人工在场跑一轮基线，暂不自动开启每周 CI 烧 key？
