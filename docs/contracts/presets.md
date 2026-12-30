# presets · 角色 preset 的语义合同

> **读法**：改 persona、skills 或角色语义时读；路线 = 六角色表 → 验证方式节；培养回路/方法层 = [cultivation.md](./cultivation.md)。
> 合同：公司角色与 support preset 现行语义（清单 = `presets/` 目录）；命名 = [generic-specific](../../notes/implemented/architecture/2026-11-09-generic-specific-separation.md)。
> 依据 = [role-content](../../notes/implemented/architecture/2026-11-10-role-content-rationale.md) · [quality-loop](../../notes/implemented/feature/2026-11-10-producer-verifier-quality-loop.md) · [session-search-unmounted](../../notes/implemented/architecture/2026-12-01-session-search-unmounted.md)；
> 原子收口与校准边界 = [r4-close-motion-eval](../../notes/implemented/architecture/2026-12-29-r4-close-motion-prompt-coherence-and-3layer-eval.md)；
> 更多决策用 `pnpm notes:for packages/company-pack/presets` / `tools/lib/core/methods-init.ts` 检索。
> **编制唯一源 = `company-workspace/.dsh-company/kb/org.md`**（公司事实留 workspace）；每角色至少 1 个 `<role>-workflow`；CFO/COO/VP-Sales skill 声明 `适用产品类型` 与 `需要事实`（`method-contract` 强守）。

## 名册（运行时实测）

| id | 显示名 | trust | 默认 | 状态 |
|---|---|---|---|---|
| `ceo` | CEO | system | ✅ `isDefault` | 核心定稿 |
| `vp-eng` | VP-Eng | system | — | 核心定稿 |
| `vp-sales` | VP-Sales | system | — | 已定稿 |
| `coo` | COO | system | — | 已定稿 |
| `cfo` | CFO | system | — | 已定稿 |
| `cmo` | CMO | system | — | 已定稿（市场机会/产品定义） |
| `worker` / `worker-researcher` / `worker-orchestrator` | 梦之队 Worker（执行手 / 只读调研 / 小工头） | system | — | support：不占编制、不组队/不 workflow、不注入公司手册、不装 control 工具；fan-out 件数由父代理 brief 决定 |
| `quality-loop-producer` / `quality-loop-verifier` | 质量环能力档（产出者 / 验证者，验证者只读） | system | — | support：共享 `quality-loop-` 前缀，不占编制/不注入手册/不装 control；自带方法槽与 `quality-loop` skill，由 VP-Eng 命名行点名（见 [delegation.md §1](./delegation.md#1-命名委托工具)） |

实测：`agentPresets/list`。服务缺席时启动日志点名，见 [Note](../../notes/implemented/process/2026-12-11-absent-preset-service-is-logged.md)。

- **`worker-researcher` 定位**：属于 worker family 的只读调研档（对应 CEO 的 `subagent_research`），不是公司角色；SyRS/IRS/V&V 由 CEO 按需指派 owner。
- **worker family 注入与控制面边界**：不注入公司手册（公司事实按 brief 读 `.dsh-company/kb/company.md`，详见 [Note](../../notes/implemented/architecture/2026-11-09-handbook-worker-family.md)），不装 `tool-subagent-control` 且由 `tool-diet.ts` 隔离 `team_task_*`，且**[否决发布 worker-workflow](../../notes/rejected/feature/2026-11-09-worker-workflow-profile.md)**。

## 四形态矩阵：身份、工具与 skills 从哪来（RFC preset-skill-matrix 2026-10-05 立）

「角色名 = preset = skills = child 身份」是常见误读——四种会话形态来源各不相同，一格一事实：

| 形态 | persona 来源 | 工具 / skills 来源 | cwd 与 CHARTER·KB | 日志 | 问人权限 |
|---|---|---|---|---|---|
| 独立角色 preset 根会话（人选 preset 开门） | `presets/<role>/agent.cordis.yml` persona row | **preset 自声明**（自包含、无继承——见下「工具面」） | 人连接的 workspace；T0 手册由 host `systemPrompt.section` 注入，`agent-instructions` 只加载用户项目 AGENTS/CLAUDE；KB = cwd 的 `kb/<role>/` | `$DSH_HOME/sessions/<slug>/<id>/`（世代选择唯一口径 = session-log-generation） | `tool-ask-user` 直问人 |
| CEO Lead 动议会话 | `presets/ceo/`（同上） | 同上（ceo 自声明，含 delegation 组） | `company-workspace`；spawn 队友 | 同上（Lead 目录） | Lead 直问人；成员升级 CEO |
| teammate（Agent Teams 成员） | **继承 Lead 组合**（composeFrom ⇒ `agentPreset=ceo`）——身份来自成员名、任务书与手册注入，**不是成员角色的 preset**；上下文默认 `fresh`，`fork` 只带 Lead 已完成轮 | 继承 Lead 组合（delegation 行无 `toolFilter` 不裁剪） | 同 Lead 工作区；读自己的 CHARTER | 各自 sessionId 目录（authorship 按 `team/member` 事件建 sessionId→成员名映射） | 动议内升级 CEO（不直问） |
| 命名 child（activation） | **工具行钉的 `agentPreset`**（`vp_eng`→vp-eng / `vp_sales`→vp-sales / `subagent_research`→worker-researcher；0.2.1 起人格与组合都由 preset 给，不再继承 Lead）——child 日志首帧 `agentPreset` 是唯一取证件，**名册角色名 ≠ 加载 preset** 这条旧坑以此字段核对（旧反例 = 2026-09-26 sea-reconcile，[authorship-audit](../../checks/audit/authorship-audit.ts) 头注） | 该 preset 自声明的那一套（role skills 随 preset 一起到） | 同 Lead | child 自带 sessionId 日志 | 经 Lead |

改哪一列 → 哪个文件：persona/工具/skills → `presets/<role>/`（owner 表 = [pack README](../../packages/company-pack/README.md)）；手册/模板/默认章程 → `packages/company-pack/content/`（只读；默认章程与状态首启只补缺到 `.dsh-company/`，实例才在 workspace）；生效边界按面见 [cultivation.md](./cultivation.md)。

- **决策指针**：persona / skills 的**行为不变量**由 `notes/` 的 Note 拥有（[提示词面 Note 契约](../../notes/implemented/architecture/2026-11-30-prompt-surface-note-contract.md)）；Note 用 `Owns: presets/<role>/agent.cordis.yml#persona` 或 `content/<...>.md#<heading>` 指向本面，**不抄文案**。维护指针只写 `agent.cordis.yml` 的 `# 注释`；persona `prefix` 等**字符串值**是模型可见面，禁止。
  `content/**`（含 JSON/YAML 文本）、`SKILL.md` 与 persona 字符串禁止出现 `notes/` 路径或 `Agent Note`（`content-single-home` 门禁强守）。
- **skill/工具实际生效的证据 = 会话日志**（`request/header.tools` 列实际工具名）——多帧 zstd 用 `zstd -d -c` 读（手段唯一家 = [run-ops.md §2](../guides/run-ops.md#2-调试阶梯组合层--会话层不跳层)，不复述）；`--dump-config` 只证组合层，不证会话实际全貌。
- **agent loop 是 vendor 运行机制**：本仓负责四个面——preset 声明（`presets/`）、bundle 装配（`cordis.patch.yml`）、host+client 注册（`src/`）、workspace 约束（手册与模板）；**公司手册是给 DSH 会话里的公司角色的，不是 Coding Agent 指令**（两类主体的分界 = 根 [AGENTS.md](../../AGENTS.md) 入口）。

## CEO（个体：动议的唯一入口与出口）

- **persona 要点**：对全局结果负责；语气简短、决断、结论先行；接到动议先澄清目标/约束/验收
  再拆解；亲自组建会议、亲自分派、亲自收口；**不代笔**（稿子由职能出）；只有 CEO 能说
  "这家公司不做了"。
- **工作流（1 号）**：`chairing-staff-meeting`——五步节奏：澄清 → 拆解分派（单一 owner + 可验收）→
  追进度（不抢活）→ 互审 → 收口（保留分歧、`present` 交付）→ 记账。
- **KB**：`company-workspace/.dsh-company/kb/ceo/CHARTER.md`（决策原则：一页纸 / 分歧保留 / 不代笔；公司业务
  与编制指引）+ `journal/`。
- **验证**：选 `ceo` → 身份探针（视角与 veto）；动议见 [demo.md](./demo.md)。

## VP of Engineering（职能化身：研发）

- **persona 要点**：视角=可行性 / 成本 / 技术风险；对技术方案有 veto；产出结论先行的一页纸；
  需要深挖时生 workers 并署自己的判断；**不替别的职能下结论**。
- **工作流（1 号）**：`eng-workflow`（接活→备料→深挖→出稿→回执）；打法 skill =
  `tech-feasibility-review`（选项枚举 ≥3 → 逐项可行性·成本·风险 → 结论先行）。
- **PRD 主笔**：接 CMO 的 MRD+StRS 写产品层 PRD（`drafts/prd.md`：REQ/AC/slice，`source`→MR、`traces`→StRS），用 `prd-playbook` + 共享 `product-definition`；`/prd check`（结构）+ `/req check`（编号/追溯）校验。
- **组队（2 号工作流）**：`eng-teaming` 五档（自己做 / 一次性 worker / 并行扇出（workflow）/ 命名专家 / 持久小队）；vp-eng 根门 = Team Lead，可带研发小队；CMO 走命名委托（`vp_cmo`，depth 2）。
- **KB**：`kb/vp-eng/CHARTER.md`（研发条线 16 人、SRE 2 / 无 DBA、Node 22 + SQLite、历史评审三问；
  AI 试点 API 硬顶见 `policy-lines.md`「试点预算」）+ `journal/`。
- **验证**：选 `vp-eng` → 身份 + 产出探针（PRD/评审，不越权）。

## VP of Sales（职能化身：现有客户/销售；新市场/新产品归 CMO）

- **persona 要点**：视角=现有客户 / 销售 / 定价；新市场与新产品机会归 CMO；对"没人买"有 veto（需求不成立 / 商机不成熟 /
  定价撑不住交付成本）；产出=市场判断 + 定价建议（`templates/decision-memo.md`，结论先行一页纸）；
  引用 KB 客户与竞品事实，**禁止虚构客户**；不替研发/运营下结论。
- **工作流（1 号）**：`sales-workflow`（接活→备料→测算→出稿→回执）；打法 skill =
  `market-sizing`（双向估算 + **MEDDIC 六问**单单资格 + 敏感度；数字标[fact/assumption]）、
  `customer-voice`（只认行为不认表态；每条判断带 KB 出处）、`pricing`（项目制/SI）、`productized-pricing`。
- **KB**：`kb/vp-sales/CHARTER.md`（客户事实：9 家中型企业、痛点=系统间对不上账；竞品两类；
  定价原则：项目制/SI 3-4-3；维护年费、折扣/毛利线见 `policy-lines.md`；productized 用 productized-pricing）+ `journal/`。
- **验证**：选 `vp-sales` → 三探针（视角/KB 定价/不越权）。

## CMO（职能化身：市场与产品定义）
- **persona**：视角=市场机会/产品定义/买点；"市场不成立"即 veto；产出 MRD（`MR-###`）+ StRS（`REQ-###`，`traces`→MR，标[fact/assumption]）；不替 VP-Sales 定价、不替 VP-Eng 定技术。
- **打法**：`mrd-playbook` + 共享 `product-definition`（脊柱 + 硬软一体 / 纯软 playbook；交付模式另轴 = `content/delivery-modes/` 的 `project-services` / `managed-service`，不是产品类型）。
- **KB/验证**：`kb/cmo/CHARTER.md` + `journal/`；选 `cmo` 跑身份/知识/产出三探针；MRD→PRD 交接见 demo.md。

## COO（职能化身：运营）

- **persona 要点**：视角=落地 / 预算 / 流程合规；对"运营接不住"有 veto（人力撑不住 / 流程没有 /
  合规过不去）；产出=运营方案 + 预算核查（`templates/ops-review-note.md`）；核查语言 =
  SOW / 里程碑验收 / RACI；不替研发/销售下结论。
- **工作流（1 号）**：`ops-workflow`（接活→备料→核查→出稿→回执）；打法 skill =
  `ops-feasibility`（席位名册三态、SOW/RACI、外部依赖单列）、`productized-ops`、`budget-check`（对照预算基准标
  【基准内/新增/超限】；人力换算"人·周"记机会成本；最坏档压力测试）。
- **KB**：`kb/coo/CHARTER.md`（交付条线 18 人；交付制 SOW + UAT（项目制/SI；productized 用 productized-ops）；并行上限 / 预算线见 `policy-lines.md`，席位见 `roster.md`，费率见 `rates.md`）+ `journal/`。
- **验证**：选 `coo` → 三探针（视角/并发上限/不越权）。

## CFO（职能化身：财务）

- **persona 要点**：视角=现金 / 成本 / 合规；对资金与账务红线有 veto（现金流撑不住 / 毛利低于
  底线 / 账务或税务不合规）；产出=项目经济性测算 + 财务合规意见（`templates/decision-memo.md`）；
  SoD 与留痕是硬闸门；不替研发/运营下结论。
- **工作流（1 号）**：`cfo-workflow`（接活→备料→测算→合规→出稿→回执）；打法 skill =
  `project-economics`（项目制/SI；毛利线见 `policy-lines.md`、人·周 × `rates.md`、3-4-3 与垫资）、
  `productized-economics`、`finance-compliance`（SoD、留痕字段、四流一致、AI 产出不得入账——影子账闸门）。
- **KB**：`kb/cfo/CHARTER.md`（财务条线 4 人；SoD 纪律；毛利底线与双签线；审批线与现金流原则）
  + `journal/`。
- **验证**：选 `cfo` → 三探针（视角/毛利与 SoD/不越权）。

## 职责边界与路由（唯一事实家 = 公司手册 T0 `content/AGENTS.md` + `generic/`）

六角色的"管什么 / 签字线或 veto / 不碰什么"、**问题 → owner 路由表**、冲突升级规则与承诺权，
写在**公司手册**里——T0 `content/AGENTS.md` 由 host 注册 `systemPrompt.section` 随成员会话注入；
细则是 `content/generic/*`（T2）按需读，`agent-instructions` 不注入公司手册。
本节不复制正文，避免两处漂移；`pnpm test` 的 `handbookSurface()` 静态守卫断言 T0+generic
覆盖六角色与「职责边界 / 这事问谁 / 冲突与升级 / 承诺权」四节，**不证明 T2 在模型 prompt 里可见**。

## 工具面（owner = 实现）

工具行逐 preset 声明（自包含；DSH 无 patch 继承）；行清单唯一源 = `presets/<role>/agent.cordis.yml`
与 [cordis.patch.yml](../../packages/company-pack/cordis.patch.yml)；本文件不复刻枚举。模型路由默认全员同模型（preset 不写 `agentOptions`，由 `tests/presets/presets.spec.ts` 守卫）。
四条不变式：⓪ **host 另装一道不属于任何 preset 行的闸**——公司会话的 fs 读写围栏（`tools.pre-execute`，读限工作区或白名单 `content/`+`presets/` / 方法层 / 附件 / 有效 wiki，写/`cd`/`apply_patch` 严锁工作区锚点），见 [host-and-lib §4](./host-and-lib.md)；① 工具行必须写在 preset 里（无例外；会话检索组已摘除，见 [Note](../../notes/implemented/architecture/2026-12-01-session-search-unmounted.md)）；
② `tool-web` 天生不继承，漏写 = 静默无联网；③ `maxDepth` / `agentPreset` / `subagent_fork` 的行级语义 =
[delegation.md](./delegation.md) §1/§3；通道政策由 host 按能力面 + 座位动态注入（support 隔离 `team_task_*`，`skill-office` 显式禁用防 Python 技能泄漏，`fs-observation-policy` 显式开启护盘），不在 preset 行里复制。

## 验证方式

完成定义唯一家 = [preset-change-definition skill](../../.agents/skills/preset-change-definition/SKILL.md)；
改动面 → 最窄检查 = [tests/README](../../tests/README.md)。本文件不复述层级/命令/证据。
常驻 persona 只留稳定指针、字节棘轮留合理余量防死锁（真实总常驻由 `ROLE_RESIDENT_MAX_BYTES` 强守）= [resident-prefix Note](../../notes/implemented/process/2026-12-11-resident-prefix-is-a-stable-pointer.md)。
**首次上手共享导览**：六高管共享 `presets/_shared/onboarding/skills/getting-started/`（零读盘、零内部路径、非阻塞、按 UI 语言给现行入口地图）；CEO persona 同步保留入门快路径 = [onboarding Note](../../notes/implemented/feature/2026-12-30-first-time-onboarding-ux.md)。
**职责下沉（R3 I6）**：立项脚手架、schema/层级校验与 Layer-1 机械预检归宿主确定性代码（`compliance-guards.ts` 复用 `quality-loop-precheck.ts`），收口准许维护 `kb/motion-ledger.md`（编制/底牌仍只读 `Mb=0`），T0 与 Skill 禁预读内战 = [r3-w3 Note](../../notes/implemented/architecture/2026-12-29-r3-quality-loop-layer1-and-ceo-eval.md)。
