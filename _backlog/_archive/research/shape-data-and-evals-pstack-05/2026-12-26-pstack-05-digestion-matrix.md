---
topic: pstack 05-shape-data-and-evals 逐条消化与取舍矩阵
intent: 将外部资料 05-shape-data-and-evals 全部核心原则与原语对照本仓现状及既定 ADR，逐条判定已有、吸收、改造或否决
---

# `05-shape-data-and-evals` 逐条消化与取舍矩阵

> 外部来源：仓外研究树 `pstack/_for_coding_agents/05-shape-data-and-evals/` 全 6 份文件（`README.md`、`BRIEF.md`、`input-data-and-schema.md`、`delegation-and-state-schema.md`、`output-behavior-and-evals.md`、`ideas-and-source-map.md`）。
> 本矩阵用于防止“重复造轮子”和“踩穿既有 `notes/rejected/` 护栏”，每条均给出本仓现行锚点与精确处置结论。

---

## 一、左头：传统软件数据建模 × 智能体四类核心 Schema

| 05 包条目 | 判定 | 本仓现状与依据 | 本轮具体处置 |
|---|---|---|---|
| 短视 Agent 投毒公理 + 一波删旧 API | **已有（继续收尾）** | `2026-12-23` L1 减熵已删旧培养迁移、隔离 3 处历史格式适配器、清零 `any`/`!`/`as never` | 仅清理 1 处残留 `@deprecated`（`cultivation.ts:535`）与 `src/` 14 处重复 `isRecord`/`asRecord` 克隆 |
| 守卫合法性判据（不吞非法态） | **已有（局部补洞）** | R4 已压 `silentCatch=0`、建逐文件 `unfilteredFallbackCatch` 棘轮 | 不新增启发式规则；修 `hub-store.ts` 非原子写与 4 处裸解析漏洞 |
| 权威 Schema 单一事实源（消灭三头漂移） | **适配吸收（高杠杆）** | `zod` 已装在 `company-pack` 却仅 4 文件使用；`Pulse` / `PresentedLedger` / `DeliverablesCatalog` / 12 处 `JSON.parse as T` 存在双头漂移与穿透 | **Host 侧**拆无环 `presented-schema.ts` + 用 Zod 收口 `req-command` 等边界；**Client/Lib 侧**零 Zod 纯校验单源化 `CompanySessionPulseSnapshot`；`company-static-audit` 把 `{ [key: string]: unknown }` 纳入 `srcRecordUnknown`、`jsonParseAs`（排除 `as unknown`）升棘轮 |
| 构造式建模 + 最简全函数刹车 | **适配吸收（克制执行）** | 读状态多已判别联合；但 `BundleManifestValidation` / `DutyConsultReply` / `CuratedPresetSettingsState` / `CultivationRecord` 仍用可选字段或注释写不变量 | 只重构这 4 处真正逼出防御分支/强转的类型 + 抽 `errorMessage()`（消 74 处 `as Error`）与 `cordis-introspect.ts`（砍半 `srcAsUnknownAs`）；严格保留流式 JSON / 历史日志全函数容错 |
| 并发拆写与幂等收敛 | **已有（修 2 处真洞）** | `writeCompanyAtomic` + `lease.ts` + `revoke-journal.ts` + `hub-docs` `If-Match` 已很强 | 补齐 `hub-store.ts` `seqWatermarkPath` 改 `writeHostAtomic`、`hub-seat-sync.ts` 与 `hub-pulse-sync.ts` 共享 `collaboration.json` 写锁 + fetch 后重读 + 可选 `schemaVersion` |
| 智能体缝隙 1：派活 5 项 + 结构化回执丢弃 | **部分适配（受 P0 约束）** | `vendor/dsh` `tool-subagent` 入参仅 `{description, name?, prompt}`，P0 禁改上游；本仓未校验回执缺项 | **开发侧**补子代理精简 kickoff 合同；**产品侧**不强改上游入参，改由 `compliance-guards` 下沉零误杀机械前置（`wait_agent <= 180s`、`quality_loop` `method:` 必填与串行） |
| 智能体缝隙 2：Tool 契约结构化 + 应用驱动六节 / `feature map` | **适配吸收** | 6 个自定义 tool 有 JSON schema，但 `verdict-hash-tool` / `cultivation_propose` 缺 `errorCode` 枚举；无单页 `feature map` | 给两个工具补 `errorCode` 枚举；在 [docs/guides/cdp-probe.md](../../../../docs/guides/cdp-probe.md) 原地补薄版 `feature map`（不建第二份事实源，注意 `doc-budget`） |
| 智能体缝隙 3：上下文指针 + 内容身份绑定（类 `git patch-id`） | **直接吸收（高杠杆）** | 仅 `verdict-r<N>.md` 绑自身 `body-sha256`；被评产物、`presented-ledger`、`signoffs/<role>.md` 全停留在易变路径 | 给 `verdict-r<N>.md`（三方孪生）、`presented-ledger`、`signoffs/<role>.md` 补齐**向后兼容的可选内容 sha256 绑定**，并在 `prd-gate` 零冲突下沉 `to-fill` 与 `quality-loop/` 存在时的裁决/blocker 校核 |
| 写码前主控先拍 `named data shape`（两套互斥形状择一） | **直接吸收** | [dev-loop.md](../../../../docs/guides/dev-loop.md)「设计四问」未要求拍定具名数据形状与两套互斥形态对比 | 补进 `dev-loop.md` 设计前置与 Plan Mode 模板（轻量化 2 行，不膨胀字节） |

---

## 二、中间底座：脚本杠杆、去 How、命名原则与执行态

| 05 包条目 | 判定 | 本仓现状与依据 | 本轮具体处置 |
|---|---|---|---|
| `build-the-lever`（确定性搬进脚本） | **直接吸收（高杠杆）** | `run-gates` / `pev-audit` / `backlog-gc` / `notes-seal` 已脚本化，但 `backlog` 结卡搬运、`notes` 归档改入链、`notes:for --diff`、`build:client` 入口仍缺 | 在 `tools/repo/` 下新增 `backlog-close` 与 `notes-archive` 脚本、给 `notes-audit-probe.ts` 增 `--for-diff`，暴露既有 `build-client.ts` 并清理 `bug-fix.md`（L30）手拼长命令 |
| 子代理反官僚（`worker.md`：`kickoff bar` 即全部 bar + 4 类不可逆暂停） | **直接吸收** | 已有上下文隔离与 `interrogate`/P-E-V，但缺“禁子代理私加流程”与“可逆自决 vs 4 类不可逆暂停”明文，且 11 个开发 skill 紧贴 8KB 硬帽（`close-out-definition` 98.8%） | 压薄 `close-out-definition` / `test-asset-definition` / `company-ui-change-definition`（守住 3 处门禁硬断言），并抽出一份统一精简子代理 kickoff 条款 |
| 删产品角色中间 How 散文 | **适配吸收（高杠杆）** | CEO 两份 skill 合计 23.7KB / 105 加粗 / 59 MUST / 17 处事故考古注记；`meta.md` 仍教无 bash 模型跑 `grep -c` | 随守卫下沉同步净删 `meta.md` 过时 `grep -c`、修正 `delegation-policy` 旧 `session id`、剥离 CEO skill 事故注记与已下沉机械规则（不动 frontmatter `description`） |
| 命名原则 + 反口号审计（点名改变了哪一个具体决策） | **直接吸收** | Note 三问较强，但 `## 备选方案` 已出现公式化“建第 59 门→违背封顶→故否”的稻草人表演 | 在 `agent-note-definition` 与 `close-out-definition` 补 1 条“禁稻草人备选、须写明原则改变了哪一真实决策” |
| 放手自治前“赢得信任 4 条件” + 每阶段 `stop-the-line` | **适配吸收** | `policy §P1/§P3` 已有轻任务三上限与停机条件，但缺新循环人工陪跑 + transcript 固化前置与中间阶段拉停回退协议 | 在 `policy §P1/§P3` 轻补前置与阶段拉停条款，并将 §P3 三上限补登进 §P7 台账 |
| 用代码规划（`prototype` 退路，不纸面硬规划） | **适配吸收** | `_backlog/methods/requirements-probes.md` 已有 `prototype`，但与主线 `dev-loop` Plan Mode 断层 | 在 `dev-loop` 显式接通“陌生域允许 `runtime/tmp/` ≤10min 一次性 scratch prototype（丢弃）→ 带真实形状进 Plan Mode” |
| `arena` 多模型并行竞争底座 | **暂不引入** | 当前主机单模型日常开发 + §P3 轻任务预算，多模型自动竞争维护税高 | 保留在人工探索手段，不建自动化脚本 |
| 仓内入库 `decisions.tsv`（长期决策轨） | **明确否决** | 撞毁 `one home per fact` 与 [2026-12-04-retire-decision-ledger-one-home.md](../../../../notes/implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md)、[2026-10-04-parallel-adr-dir-and-generated-note-index.md](../../../../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md) | 永不入 git 建长期决策表 |
| 只追加临时执行态 TSV（`phase=start` + 指针证据 + 异厂商 `Attention` 投喂） | **严格有界改造** | `runtime/` 封闭九槽禁 `runtime/goals/`；长程 `/goal` 与 Eval 爬山确有断点续跑与坐标投喂需求 | **仅限 `runtime/reports/goals/` 与 `runtime/reports/eval/`（gitignored）**，仅当实际跑长程 `/goal` 或 Eval 多轮爬山时按需产出，绝不与六行回执双份手抄 |

---

## 三、右头：双编辑行为测、数字纪律与零泄题盲测 Eval

| 05 包条目 | 判定 | 本仓现状与依据 | 本轮具体处置 |
|---|---|---|---|
| 双编辑标尺（破行为必红 / 改内部必绿） & 宁要真命令不凑坏单测 | **已有（定点清债）** | DSH 真运行时单测栈极强；但 `duty-host.spec.ts` 未登记 `vi.mock` 9 个内部模块，`client-face`/`client-css`/`presets.spec.ts` 残留源码与措辞正则 | 拆解 `duty-host.spec.ts` 9 模块 mock 为 3 真实现 + 可选 `deps` 注入；清理 `client-face`/`client-css` 遗留源码锁；随主线 2 协同释放 `presets.spec.ts` 脆弱文案锁 |
| 真表面验收四红线 & 安全清理 PID | **已有（修 4 车道漏洞）** | `cdp-probe` / `ui-scene` / `release-process` 极强；但 `preset`/`client-load`/`replay`/`lane-harness`/`cdp-driver` 仍用粗糙 `SIGTERM + sleep` | 在 `tools/drivers/` 下抽轻量进程组清理模块（`process-group`，合规无 layering 冲突）统一 5 处进程组安全清理 |
| `explain-the-number` 管性能与 Eval（`run count + spread + limiter + noise floor` + Eval 三追问） | **直接吸收（高杠杆）** | `behavior-eval` 的 `pooledWithinCaseSigma` 全对/全错退化为 `0`；终端 `meanPassPowerK < 1` 不分 tier、不报归因与 limiter；`scale-budget` 只取 `minMs` | 修 `behavior-eval.ts` 引入 `saturated` 态 + `wilsonPooledSigma` 下界、Regression/Capability 分层门控与 `explain` 块；补 `scale-budget`/`ask-latency-probe` spread 输出 |
| 零泄题 Eval 10 考场禁词 | **直接吸收（补全词表）** | `behavior-eval-corpus.ts` 漏 3 词；`verifier-calibration.ts` 漏 5 词；`sdk-eval-preset-bridge.ts` 路径含 `eval` | 两套语料收口共享一套上下文短语禁词表（零误杀 11 处业务词）；将驱动桥接文件名中性化 |
| Transcript 真实读取核真 + ITT vs PP 双切片 | **直接吸收（修真洞）** | `verifier-calibration-audit.ts` `--live` 不查 `file-read`/`skill-invoke`；`behavior-eval.entry.ts` trial 异常直接 `throw` 丢整轮 | 抽纯函数 `auditVerifierReadEvidence` 接入 `--live`/`--self-test`；trial 异常转结构化 `trialError`（保 `outcome: 0`）并输出 ITT/PP 双切片；**立刻修正 `tests/failure-classes.md:20` 过时 `J=1.0` 假证** |
| 负向控制 + A/B 顺序互换 | **已有（待人工在场活跑）** | 已有 2 条 CEO 负向控制 + `verifier-calibration` 双序换位代码 | 后续按需在人工在场预算下补跑盲化后 `--live --order-swap` 与剩余 12 题 `rc.4` 基线 |
| 重建异厂商自动行为裁判平台 / 三臂 `no-prose` 消融 / `pre-push` diff-mutation | **明确否决** | 已在 `2026-12-23` L4 Note 与 `2026-12-21` rejected Note 证伪否决 | 维持否决，不重复造沉没平台 |
| 冻结退出谓词 + `hillclimb` 最小尝试轮数下限 | **暂不引入自动化** | 本仓当前无过夜性能爬山需求，受 `policy §P3` 轻任务预算约束 | 仅保留思维规范，不写无人值守循环脚本 |
