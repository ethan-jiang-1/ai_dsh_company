# 决策台账（跨切面宪法路由表）

> **ADR 标准找法**：① 先读受影响域的 `docs/contracts/*.md`（或顶层合同）看本域核心 `implemented/` 与全部 `rejected/` 禁区，改具体文件跑 `pnpm notes:for <path>`；② 扫本页对应领域小节 + `notes/rejected/` 目录树；③ 默认 `rg` 搜活跃 `notes/`（仓根 `.rgignore` 屏蔽 `/notes/archived/`，历史考古才显式查 `notes/archived/` 或加 `--archived`）。
> **准入与性质**：本页只收跨多域、需 `D#` 短码高频引用的宪法决定（`D# → 一句话 ≤100 字 → 决定的家`）；**新决策默认只写 Note + 挂回所属活合同页，不再新开 D 号**。编号永不重用/删除；完整废止移入「[已退役](#已退役)」，现行行必带 ≥1 条非冻结活载体链接（冲突时以活合同/Note 为准；`ledger-routing` 门禁强守）。

## 现行决定

### 总架构、包形态与运行边界

| # | 一句话 | 决定的家 |
|---|---|---|
| <a id="d1"></a>D1 | 自写包只有一个（company-pack）；角色是 preset 目录不是包 | [architecture Note](../notes/implemented/architecture/2026-11-10-architecture-rationale.md) |
| <a id="d3"></a>D3 | repo 形态 = 独立 repo + `vendor/dsh` pinned submodule + 双 home | [architecture Note](../notes/implemented/architecture/2026-11-10-architecture-rationale.md) |
| <a id="d5"></a>D5 | 第 0 天零自定义 JS：纯配置 pack 即可跑通 demo v0 | [architecture Note](../notes/implemented/architecture/2026-11-10-architecture-rationale.md) |
| <a id="d7"></a>D7 | KB 三载体：角色知识→preset skills；公司手册→project root；活数据→workspace | [architecture Note](../notes/implemented/architecture/2026-11-10-architecture-rationale.md) |
| <a id="d9"></a>D9 | 上游缺口若成刚需→提 seam，不 vendor patch | [roles-isolation](../notes/implemented/architecture/2026-11-10-roles-isolation-rationale.md) |
| <a id="d12"></a>D12 | patch 语义：`- id:` 只替换已有行，新增行必须 `- insert:` 子列表 | [bootstrap §插拔速查](./guides/bootstrap.md) |
| <a id="d14"></a>D14 | 显示名 = 角色名（2026-11-09 收窄：公司名只在品牌/身份面；preset id 保持 kebab） | [generic-specific](../notes/implemented/architecture/2026-11-09-generic-specific-separation.md) · [wochen-naming](../notes/archived/architecture/2026-09-22-wochen-naming.md) |
| <a id="d17"></a>D17 | 公司事实全部留 workspace 活数据；pack 不含公司事实（**出厂样例除外**——`content/state` 与 `charters` 是首启只补缺的默认值，不是活数据） | [presets](./contracts/presets.md) · [pack content](../packages/company-pack/content)（dev 盘 = `company-workspace/`，gitignored） |
| <a id="d41"></a>D41 | 公司名 = 梦之队（Dream Team）；公司名只在品牌/身份面（D14 前缀 2026-11-09 收窄） | [presets](./contracts/presets.md) · [generic-specific](../notes/implemented/architecture/2026-11-09-generic-specific-separation.md) · [dreamteam-naming](../notes/archived/architecture/2026-10-10-dreamteam-naming.md) |
| <a id="d46"></a>D46 | 产品仓历史只留产品与合成 fixtures；真实部署证据移私有仓；remote 重建为 private | [repo-hygiene](./contracts/repo-hygiene.md) · [run-bundle-install-unit](../notes/archived/architecture/2026-10-24-run-bundle-install-unit.md) |
| <a id="d51"></a>D51 | 插件即产品：`company` profile + workspace 自持 run bundle（v2 入口形状升为 D52；方法层/账本留 host 沿用） | [profile](./contracts/profile.md) · [data-model](./contracts/data-model.md) · [v2 manifest Note](../notes/archived/architecture/2026-11-01-plugin-as-product-v2-manifest.md) |
| <a id="d52"></a>D52 | 插件即产品 v3：DSH-native 入口；无 launcher；内容在包；run bundle 与账本按 workspace 分区 | [v3 Note](../notes/implemented/architecture/2026-11-01-plugin-as-product-v3-native-entry.md) |
| <a id="d53"></a>D53 | 会话检索**不进公司产品面**（2026-12-01 起：工具在真实 home 三档 deadline 全超时，整组摘除）；不替换 host 行的安装约束仍然有效 | [session-search Note](../notes/implemented/architecture/2026-12-01-session-search-unmounted.md) |

### 角色、委派协作与培养

| # | 一句话 | 决定的家 |
|---|---|---|
| <a id="d2"></a>D2 | 角色 = agent preset（persona 行 + 自有 skills/ + 工具行），preset 只放差异 | [architecture Note](../notes/implemented/architecture/2026-11-10-architecture-rationale.md) |
| <a id="d4"></a>D4 | demo 主通道 = Agent Teams；事件从 CEO 进出由 Lead-only 权威内建 | [architecture Note](../notes/implemented/architecture/2026-11-10-architecture-rationale.md) |
| <a id="d8"></a>D8 | 跨会话角色记忆 = workspace journal 文件（`kb/<role>/journal/`） | [roles-isolation](../notes/implemented/architecture/2026-11-10-roles-isolation-rationale.md) |
| <a id="d16"></a>D16 | 角色模型路由 = 全员同模型（不写 `agentOptions`） | [presets](./contracts/presets.md) · [tests/presets](../tests/presets/presets.spec.ts) |
| <a id="d18"></a>D18 | CEO 命名委托不承担续驶（0.2.1 起每次调用 = activation，终稿走完成通知）；续驶归 team；CEO preset 不放全局控制行 | [delegation](./contracts/delegation.md) |
| <a id="d25"></a>D25 | 培养 = 改 `presets/<role>/`（生效边界按面）；学习 = journal 唯一载体（2026-10-13 扩三面 → D43） | [cultivation](./contracts/cultivation.md) · [twin-cultivation](../notes/archived/feature/2026-09-24-twin-cultivation.md) |
| <a id="d43"></a>D43 | 培养三面：总部培养工坊 + 主视图入口；方法层公司级（M3 起）；CEO 仅建议权（D25 部分演进） | [cultivation](./contracts/cultivation.md) · [agent-cultivation-loop](../notes/archived/feature/2026-10-13-agent-cultivation-loop.md) |
| <a id="d57"></a>D57 | 需求编号=身份（MR/REQ/IF/TC）；层归文档头、状态归条目；`/req check` 判重复/悬空/退役/孤儿/覆盖 | [content-charter](./contracts/content-charter.md) · [PRD headings Note](../notes/implemented/architecture/2026-11-13-prd-headings-definition.md) · [teaming Note](../notes/archived/feature/2026-11-07-requirements-teaming-program.md) |
| <a id="d58"></a>D58 | VP-Eng 三门：根门=Lead（带小队）；命名 child 按 agentPreset 请 CMO；CEO teammate 受 maxDepth 1 | [delegation](./contracts/delegation.md) · [delegation-model](../notes/implemented/architecture/2026-11-09-presets-delegation-model.md) · [teaming Note](../notes/archived/feature/2026-11-07-requirements-teaming-program.md) |
| <a id="d60"></a>D60 | 质量环 = 两个 support 能力档 + 流程 skill + 角色方法层（任务书点名 `<pack>@<version>`）+ 事后审计；对外签字归人 | [Note](../notes/implemented/feature/2026-11-10-producer-verifier-quality-loop.md) |
| <a id="d61"></a>D61 | PRD 定义形态 = headings（`### REQ-###` 小节 + 行首字段）；旧 json-ledger 只读兼容；`present` 前自动 `/prd check`，红则拒绝交付 | [PRD headings Note](../notes/implemented/architecture/2026-11-13-prd-headings-definition.md) |

### 数据、交付物与 Web 客户端

| # | 一句话 | 决定的家 |
|---|---|---|
| <a id="d6"></a>D6 | UI 分层：第 0 层用官方原生 L0/L1 槽位与团队 UI，公司视图/皮肤层进同 pack client 面 | [ui-demo](../notes/implemented/architecture/2026-11-10-ui-demo-rationale.md) · [client-ui](./contracts/client-ui.md) · [D69](#d69) |
| <a id="d20"></a>D20 | 交付物三态判据：成品 = Lead 的 `present`；比对按 slug+角色身份不按路径 | [demo](./contracts/demo.md) · [deliverables-check](../checks/audit/deliverables-check.mjs) · [r4-workshop-flow](../notes/archived/process/2026-09-22-r4-workshop-flow.md) |
| <a id="d22"></a>D22 | 在场板主键 = team roster；冷启动 = 读 `agentTeam` 投影推送（原拉式轮询 0.1.7 起停用） | [client-ui](./contracts/client-ui.md) · [org-presence-board](../notes/archived/feature/2026-09-22-org-presence-board.md) |
| <a id="d44"></a>D44 | 成品目录 = 盘上 meta/final 的生成索引 + 只读右栏页签；host 生成（present 事件投影，未核=null）；完整审计仍归操作员 | [data-model](./contracts/data-model.md) · [client-ui](./contracts/client-ui.md) · [deliverables-catalog](../notes/archived/feature/2026-10-19-deliverables-catalog.md) |
| <a id="d67"></a>D67 | 跨会话挂起审批走 `session/page` 投影重建，不新增宿主 API；读面失败须点名盘与原因 | [cross-session Note](../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md) · [diagnosable Note](../notes/implemented/feature/2026-11-21-diagnosable-failure-and-scope.md) |
| <a id="d69"></a>D69 | DSH 原生 UX/UI 扩展（S1–S4）：零 vendor 改动与 L2/L3 禁区，聚合页签+全局总部 | [ux-upgrade Note](../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md) · [client-ui](./contracts/client-ui.md) |

### 验证、Eval 与测试资产

| # | 一句话 | 决定的家 |
|---|---|---|
| <a id="d15"></a>D15 | 完成定义 = 该面最小「真检查」通过；发现权在代理一侧不在人 | [testing](./testing.md) · [dev-loop](./guides/dev-loop.md) · [agent-workflow](../notes/archived/process/2026-09-22-agent-workflow-community-practice.md) |
| <a id="d40"></a>D40 | 事故护栏复原：`preset-required-config` 门禁（判据 = vendor committed config-catalog） | [preset-required-config](../checks/gates/preset-required-config.mjs) · [presets](./contracts/presets.md) · [guard-restoration](../notes/archived/process/2026-10-09-postmortem-guard-restoration.md) |
| <a id="d73"></a>D73 | Eval Wave 1：清理 probe 坏正则/8 项游离资产；离线 6 红线 Minefield+DAG+first-attempt 接入 `diagnose --tree` | [Wave 1 Note](../notes/implemented/testing/2026-11-29-eval-wave1-diet-and-minefield-oracle.md) |
| <a id="d74"></a>D74 | Eval Wave 2：DSH-SDK 隔离多跑（`Rc/Mb=0` + 自检 + `pass^k` + `M_old=1` NFR + 三元组锁，吸收 `product-team-e2e`） | [Wave 2 Note](../notes/implemented/testing/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) |
| <a id="d75"></a>D75 | Eval Wave 3：DSH Feedback 脱敏回流、18 题行为集（4 对蜕变）与 Verifier Agresti-Coull Youden J 校准 | [testing](./testing.md) · [agent-eval skill](../.agents/skills/agent-eval-definition/SKILL.md) · [Wave 3 Note](../notes/archived/testing/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) |
| <a id="d76"></a>D76 | Eval Wave 4：按会话统计保依赖瘦身工具、硬红线下沉 `tools.guard()`、规则代谢与逃逸率/变异 | [policy](./policy.md) · [testing](./testing.md) · [Wave 4 Note](../notes/archived/testing/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md) |
| <a id="d78"></a>D78 | DSH 插件五台阶内化：对表（`tests/failure-classes.md`）= 唯一家，执行单 `test-asset-definition` 步骤 2 + 包层指针 = 触发点 | [五台阶 Note](../notes/implemented/testing/2026-11-30-dsh-five-step-ladder-gap-closure.md) |
| <a id="d80"></a>D80 | 前道防逃逸四防线：全量面板 generator、pre-push 增量覆盖、工具面一致与规模基线 #11、探针脏环境默认红线与 `/slash` 走查 | [pre-push 覆盖](../notes/implemented/process/2026-12-03-prepush-incremental-coverage-and-dev-discipline.md) · [前道守卫](../notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md) · [探针红线](../notes/implemented/testing/2026-12-03-probe-dirty-fixtures-and-ux-redlines.md) |

### 维护面、发布与仓库卫生

| # | 一句话 | 决定的家 |
|---|---|---|
| <a id="d27"></a>D27 | 升 pin 偏离官方事务（嵌套工作区不能 vendor 自建）⇒ 手工簿记 + 门禁留证 | [release](./contracts/release.md) · [pin-upgrade-0.2.0-rc.2](../notes/archived/process/2026-09-30-pin-upgrade-0.2.0-rc.2.md) |
| <a id="d42"></a>D42 | vendor 升 pin＝用户策动制（agent 不盯不评不建议）＋渠道只认 RC/正式版，alpha/beta 通通不管 | [release](./contracts/release.md) · [pin-upgrade-policy](../notes/archived/process/2026-10-12-pin-upgrade-policy.md) |
| <a id="d54"></a>D54 | 发布姿态 = MIT + npm 身份 + 市场 index 交接；npm publish 仍人工（[publish-handoff](./guides/publish-handoff.md)） | [lifecycle Note](../notes/implemented/process/2026-11-01-plugin-lifecycle-publish.md) |
| <a id="d55"></a>D55 | 发行版六轴与术语对齐：公司状态/run trace；发布字节装 `_dist`、sourceFingerprint；docs-first legacy 名 | [distribution-alignment Note](../notes/implemented/process/2026-11-02-distribution-alignment.md) |
| <a id="d63"></a>D63 | 维护面 = 两层（oracle/entry）× 三面（judge/show/operate）；目录默认面 checks/probes/tools，例外住 reference | [Note](../notes/implemented/process/2026-11-16-maintenance-surface-declaration-and-migration.md) |
| <a id="d64"></a>D64 | 维护面根目录三仓统一 checks/probes/tools = 承诺方向（先纯化后统一、独立迁移项目；D63 分类法仍现行） | [Note](../notes/implemented/process/2026-11-16-surface-root-unification-direction.md) |
| <a id="d65"></a>D65 | 共享实现按归属分层：跨面地基 `tools/lib/`（自包含）、judge `checks/lib/`、show `probes/lib/`、测试专属 `tests/support/` | [Note](../notes/implemented/process/2026-11-17-lib-ownership-split.md) |
| <a id="d66"></a>D66 | 清理只移共享件：模块/台账/基线归 tools/lib 或 checks/lib、mutation 归 tests/support；面库方向与清单 kind 机械守；probes/tests 不重排 | [Note](../notes/implemented/process/2026-11-17-surface-ownership-cleanup.md) |
| <a id="d68"></a>D68 | 源码接手面 repo-closed 判据与 preset 挂载健康面：链接禁出仓，启动日志点名 broken | [handoff Note](../notes/implemented/process/2026-11-25-handoff-repo-closed-gates.md) |
| <a id="d72"></a>D72 | 13 维接手全绿护栏：双 owner 注入原语、全量 spec 进 tsc、137 单源包+三向依赖、总常驻预算与诊断自检 | [testing](./testing.md) · [repo-handoff](./guides/repo-handoff.md) · [13d-readiness Note](../notes/archived/process/2026-11-28-all-green-13d-readiness-closure.md) |
| <a id="d77"></a>D77 | 12 维健康度收口（0.11.12）：强制 `pnpm run setup`、去客户端/宿主单例、封顶 74 门禁、瘦身常驻上下文与 R4 棘轮 | [policy](./policy.md) · [bootstrap](./guides/bootstrap.md) · [12-dim remediation Note](../notes/archived/process/2026-11-30-12-dim-health-remediation.md) |

### 工程治理、文档与 Backlog/Notes

| # | 一句话 | 决定的家 |
|---|---|---|
| <a id="d10"></a>D10 | docs/ 按性质分层，不按时间分层；否决「初始化/」目录方案 | [docs/AGENTS.md](./AGENTS.md) |
| <a id="d13"></a>D13 | 开发纪律沿用 DSH；偏离须登记。默认适配自由已收紧 | [AGENTS.md](../AGENTS.md) |
| <a id="d23"></a><a id="d24"></a>D23+D24 | 开发流条目制：每条默认新上下文接手 + feature 先 Plan Mode（原 ROADMAP 队列由 D32 裁撤） | [policy §P1](./policy.md) · [roadmap-retirement](../notes/archived/process/2026-09-28-roadmap-retirement.md) |
| <a id="d26"></a>D26 | 文档卫生按指导价值取舍；文件/行数仅观察，不是完成门槛 | [dev-loop](./guides/dev-loop.md) |
| <a id="d28"></a>D28 | 枚举型事实的家 = 实现自己（文档只留分层原则 + 指针） | [docs/AGENTS.md](./AGENTS.md) · [entry-chain-debt](../notes/archived/process/2026-09-26-entry-execution-chain-debt.md) |
| <a id="d29"></a>D29 | 自主优先协议：先探索后发明、借鉴成熟插件、REVIEW 分级 | [policy §P5](./policy.md) |
| <a id="d30"></a>D30 | notes 侧旧 research 层退役（triage 归 notes/README）；现行调研家 = _backlog/research/ | [notes/README](../notes/README.md) |
| <a id="d31"></a>D31 | 推敲空间 `_backlog/`；只承载判断材料、不承载授权；现行制度 2026-10-09 重立 | [policy](./policy.md) · [five-gates Note](../notes/implemented/process/2026-11-02-backlog-five-gates.md) · [issue-lifecycle](../notes/archived/process/2026-10-09-backlog-issue-lifecycle.md) |
| <a id="d32"></a>D32 | 队列层退役（ROADMAP.md 删除）；已批→RFC 状态行「批准：」标记 | [policy](./policy.md) · [proposed/AGENTS](../notes/proposed/AGENTS.md) · [roadmap-retirement](../notes/archived/process/2026-09-28-roadmap-retirement.md) |
| <a id="d33"></a>D33 | `_backlog` 章制回借（主干框架/章程账本二分/索引交叉核对门禁/全日期卡名） | [backlog-liveness](../checks/gates/backlog-liveness.mjs) · [five-gates Note](../notes/implemented/process/2026-11-02-backlog-five-gates.md) · [charter-refit](../notes/archived/process/2026-10-03-backlog-charter-refit.md) |
| <a id="d34"></a>D34 | intents.md 退役（禁第三本账、集中 INDEX、Domain 头与平行 ADR 目录；目录树 + `YYYY-MM-DD` 文件名即清单） | [notes/README](../notes/README.md) · [否决平行 ADR/INDEX](../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md) |
| <a id="d36"></a>D36 | 决策台账纯路由双表（`docs/decisions.md` 真身 + 6 域分节 + `#dN` 锚点 + 现行活载体）+ `ledger-routing` 门禁 | [ADR 原生 SSOT Note](../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md) · [unification Note](../notes/implemented/process/2026-11-14-decision-ledger-unification.md) · [ledger-routing-table](../notes/archived/process/2026-10-09-ledger-routing-table.md) |
| <a id="d37"></a>D37 | `docs/` 分层规则唯一家住 `docs/AGENTS.md`（含「不属于这层」列）+ `doc-taxonomy` 门禁 | [docs/AGENTS.md](./AGENTS.md) · [doc-taxonomy](../checks/gates/doc-taxonomy.mjs) · [docs-tier-taxonomy](../notes/archived/process/2026-10-09-docs-tier-taxonomy.md) |
| <a id="d38"></a>D38 | implemented/ Note 的**事实落点**随改动就地改新（决定正文仍冻结）；生效日分档 + `zz-` 假路径记号 | [implemented-note-currency](../notes/implemented/process/2026-10-09-implemented-note-currency.md) |
| <a id="d39"></a>D39 | 完成定义 skills 住 `.agents/skills/`（清单 = 目录本身）；程序进 skill、可机械判断的才进 gate | [policy](./policy.md) · [close-out skill](../.agents/skills/close-out-definition/SKILL.md) · [completion-skills](../notes/archived/process/2026-10-09-completion-definition-skills.md) |
| <a id="d47"></a>D47 | backlog→notes 交接契约：用户是队列；notes 不是收件箱；卡顶结论/去向为记录家；关闭以结论确认为准 | [policy](./policy.md) · [handoff-boundary](../notes/implemented/process/2026-11-30-backlog-note-handoff-boundary.md) · [handoff-contract](../notes/archived/process/2026-10-25-backlog-notes-handoff-contract.md) |
| <a id="d49"></a>D49 | notes 长期治理：取代回链门禁 + 机械审计（收据层已随 D79 移出 notes）；收敛证据随归档件 | [governance](../notes/implemented/process/2026-10-30-notes-consistency-governance.md) · [D79](#d79) |
| <a id="d50"></a>D50 | 研究按研究题组织：题目录 + 题名页（问题/消费者/产出的卡/材料）；双索引一题一行；`backlog-liveness` 两级校验 | [research-topics Note](../notes/implemented/process/2026-10-30-backlog-research-topics.md) |
| <a id="d56"></a>D56 | backlog 五道门：issue `待落地`、研究题名页 `调研中/已定性`、去向封闭集与审查记录、门票由门禁钉住；不加 `落地中/待审` | [five-gates Note](../notes/implemented/process/2026-11-02-backlog-five-gates.md) |
| <a id="d62"></a>D62 | 缺陷修复轨显性化：bug-fix 方法 + 按根因成批 + 修复就绪四节证据门 | [Note](../notes/implemented/process/2026-11-15-defect-fix-method.md) |
| <a id="d70"></a>D70 | `docs/` 架构主干与单向依赖：禁链 `_backlog/`；材料性与自授权收回政策层；子架构合入 `contracts/` | [docs/AGENTS.md](./AGENTS.md) · [policy](./policy.md) · [docs-alignment Note](../notes/archived/process/2026-11-27-docs-architecture-and-dependency-alignment.md) |
| <a id="d71"></a>D71 | `root → docs/` 16 文件骨架（顶层 6 + 三分区）、UTF-8 字节预算、自动包目录与双向命令表 | [16-file alignment Note](../notes/implemented/process/2026-11-27-docs-16-file-standard-alignment.md) |
| <a id="d79"></a>D79 | notes/ 全量对齐 DSH：`{lifecycle}/{class}` 闭集 + 统一格式 + 归档哈希封存 + 四分处置 | [对齐 Note](../notes/implemented/process/2026-11-30-dsh-agent-note-alignment.md) · [ADR 原生 SSOT Note](../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md) |

## 已退役

| # | 一句话 | 决定的家 |
|---|---|---|
| <a id="d11"></a>D11 | 迭代单位 = 垂直轮（轮次制已由条目制与 D32 退役） | [roadmap-retirement](../notes/archived/process/2026-09-28-roadmap-retirement.md) · [D32](#d32) |
| <a id="d19"></a><a id="d21"></a>D19+D21 | R5 拆轮 + 搁置池准入（轮次制与搁置池已随 D32 退役） | [roadmap-retirement](../notes/archived/process/2026-09-28-roadmap-retirement.md) · [D32](#d32) |
| <a id="d35"></a>D35 | notes 分类 owner 文件 + `notes-liveness` 门禁（2026-11-30 退役；树/格式/封存由 D79 承接） | [notes/README](../notes/README.md) · [D79](#d79) |
| <a id="d45"></a>D45 | run bundle 物理单元 v1（home 持身份；身份与入口已由 D51/D52 取代） | [RFC run-bundle-install-unit](../notes/archived/architecture/2026-10-24-run-bundle-install-unit.md) · [D52](#d52) |
| <a id="d48"></a>D48 | 目录独立启动 = 隔离 home + web profile + copy 骨架（产品入口已由 D52 取代） | [standalone-deployment](../notes/archived/process/2026-10-25-standalone-deployment.md) · [D52](#d52) |
| <a id="d59"></a>D59 | SA/SQA 专职委派子人格与域审计制（2026-11-09 退役；SyRS/IRS/V&V 按需指派，质量环归 D60） | [退役 Note](../notes/archived/simplification/2026-11-09-retire-sa-sqa.md) · [D60](#d60) |
