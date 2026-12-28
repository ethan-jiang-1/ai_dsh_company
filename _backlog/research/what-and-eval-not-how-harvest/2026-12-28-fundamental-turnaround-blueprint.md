---
topic: 根本改观本仓的五条结构性杠杆、分阶段实施路线与不可糊弄的退出度量
intent: 回答“亡羊补牢是否来得及、如何从根本上扭转缺陷率与产品智能体质量”，给出减法优先、可独立拆卡验收的 Phase 0–2 蓝图与待人拍板的 Frontier 决策
---

# 根本改观本仓的蓝图（Phase 0–2）

## 一、为什么现在采纳不晚，但绝不能以“第 9 波加门/加文档”的方式采纳

亡羊补牢完全来得及，前提是认清**症结是范式反转，而不是检查不够多**：本仓已经有 58 道门禁、470 个 spec、133,759 行测试和 ~120 KB 核心流程文档；如果把 `06-what-and-eval-not-how` 再次消化成“第 59 道门禁 + 又一份 8 KB skill + 第 9 轮找 Bug 清单”，那恰恰背叛了 `06` 自己反对重流程官僚的立场，只会把维护税和缺陷密度一起推高。

**根本改观只有一个动作方向：做减法、抬深 Seam、救活真 Eval。**

## 二、五条高杠杆结构变革

### 杠杆 1 · 硬功夫：按缺陷簇深化 Seam + 给“Replace, don't layer”松绑

1. **暂停无差别“第 9 轮找 Bug”**，把工程带宽集中投向能一次性终结整类缺陷的 **3 个缺失原语 + 5 个已证架构候选**：
   - **Client 读模型与显式边界原语**（终结 2026-12-27 Round 3 中 29/46 的高频复发簇）：
     - 显式 `BoundedResult<T>`（**二轮勘误**：改为复用既有 `Bounded<T>` 并收口 6 旁路，见 [二轮勘误](./2026-12-28-round2-primary-source-verification-and-corrections.md)；根治静默截断 `BUG-1217/1218/1220/1223/1248/1249`）；
     - 显式 `Loadable<T>` / `AsyncProjection<T>`（区分 `loading` / `unreadable` / `ready-empty` / `ready-data`，根治首帧假空态 `BUG-1212/1213/1235/1236`）；
     - 统一 Client 投影读模型 Seam（收拢 `presence`/`tree`/`stream`/`history`/`catalog` 权威合流，终结 `BUG-1214/1215/1230/1242..1247/1256` 多端打架）+ 落地 [hotspot 巡检](../../_archive/research/deep-modules-and-layout-harvest/2026-12-26-hotspot-architecture-scan.md) 候选 `C1`（收口三套待办历史扫描到 `attention-source`）与 `C3`（资源页签刷新状态机收口）；
     - 类型化校验错误枚举 + 共享文本解析/脱敏原语（终结 `BUG-1221/1222/1224..1226/1232/1233/1240/1250`）。
   - **Host 深模块收口**（优先落地已证 `Strong` 与高杠杆候选）：
     - `H1`：单一 Host 工具守卫装配 Seam（收口 7 处重写的 Cordis `guard`/pre-execute/dispose 协议）；
     - `H2`：删除已失活的旧 workspace 文件账本状态机（纯减法）；
     - `H3`：建立唯一 `presented-ledger` commit owner；
     - 续拆 `cultivation.ts`（1,676L）与 `company-resources.tsx`（1,658L）中的混责编排段。
2. **解除测试石化反向激励**：
   - 允许新设计的公开 Seam 行为测试或编译期不变量**显式承接并归并**被替代的旧浅层白盒 `BUG-NNN` 守卫（保留历史编号追溯，允许删掉旧浅层 spec 文件并同步下调 `coverage-baseline.json`），真正跑通 `Replace, don't layer`。

### 杠杆 2 · 流程换挡：左端锁 What/词表 + 右端立 `CODING_STANDARDS.md` 真双轴审查 + 实现态减重

- **左端前置**：
  - 维护一页**零实现细节的业务领域词表**（先锁定 `attention/completion/pending`、`seat/presence/delegation`、`motion/deliverable/final`、`loading/unreadable/empty/truncated` 等反复撞车的概念），消除跨端同词异义；
  - 在 `_backlog/issues/` 与 Plan Mode 出口强制写入 **4 项 What**：`Current -> Desired` + 详尽失败路径 User Stories + 公开 Schema 与硬不变量 + **预约定公开 Seam（附 1 行权衡：抓什么/漏什么/耗时）** 与 `Out of Scope`。
- **右端物理隔离双轴审查**：
  - 新建极薄根部 **`CODING_STANDARDS.md`**（仅 Review 子代理读取，实现态零上下文税），沉淀工具抓不到的结构/命名/状态/错误边界判断规矩；
  - 将 `docs/policy.md` §P5 的 `interrogate` 盲审升级为**两个互不污染的并行 Fresh-Context 子代理**：
    - **Spec 轴**：核对 What 契约、失败路径与遗漏清单（只引契约原文）；
    - **Standards 轴**：核对 `CODING_STANDARDS.md` + Fowler 12 坏味道基线（工具已查项跳过，分开呈报、不合并排序）。
- **实现态减重**：
  - 使用全局 `writing-for-agents` 对 `AGENTS.md`、`_backlog/AGENTS.md`（5,975B）、`_backlog/methods/bug-fix.md`（24,152B）与 11 份 `.agents/skills/`（57,307B）做 `no-op` / 环境缓存 / 否定堆砌剪枝，并把散落各处的判断规矩迁进 `CODING_STANDARDS.md`；
  - 评估收敛高频事务提交税（如避免每次文档微调都单独刷 `_dist/安装手册.md` 提交）。

### 杠杆 3 · 下笔改代码换挡：Seam-First 垂直切片 TDD + 2 秒必红 + 熔断打前提 + `retro`

- **Feature 路径**：全局 `grilling` 清空 frontier → 锁 What + Schema + Seam（高杠杆核心接口启用 `Design-It-Twice`，3 路 fresh-context 互斥方案）→ 全局 `tdd` 单 Seam 垂直切片红→绿（重构延至 Review 阶段）。
- **Bug / Flake 路径**：先立满足四标（Red / Deterministic / Fast / Agent-runnable）的 2 秒必红循环再读码猜因；**凡命中 `CIRCUIT_BREAKER`（≥2 波或有 FixBite）一律禁止局部最小补丁**，先做前提攻击与预重构/深化切片。
- **环境复盘路径**：每次坎坷会话或出现 ≥2 次 FixBite 后运行全局 `retro`，只向人类提出分级候选改进（经人勾选批准才改检查/标准/指针，绝不静默装 hook）。

### 杠杆 4 · 智能体质量根本重构：救活 `Youden J = 0` Verifier + 三层评测金字塔 + 实证减重

1. **P0 急救唯一 LLM Judge（`quality-loop-verifier`）**：
   - 针对 `runtime/reports/eval/2026-12-28-post-gap-verifier-live.json` 暴露的 **`TPR=1.00 / TNR=0.00 / Youden J=0.0000 / positionFlipRate=0.0556`**，先做一次逐题根因审计（拆开 9 份好稿：究竟是金标好稿确实缺项、`system-architecture` / `vv-plan` 检查条文过于绝对导致无法全过，还是 verifier 角色指令诱发过度拒收）；
   - 按 `06/what-to-evaluate-ai.md` **切分确定性与语义**：所有确定性追溯/字段/计数一致性下沉 Layer 1 代码校验，LLM Verifier 只评真语义判断；
   - 重跑盲化 `--live --order-swap` 校准：目标 **`Youden J >= 0.60 && TNR >= 0.70 && positionFlipRate == 0`**；若调修后仍不达标，诚实退回“确定性代码校验 + 人工抽验”，绝不让假裁判继续挂着自动把关名义。
2. **重建 Layer 3 双层评测金字塔**：
   - **Tier A · 秒级原子能力 Seam Eval（SDK 风格具名边界）**：把核心概率决策拆成独立、快跑、低成本的具名能力（如 CEO 轻重分流、角色派发选择、CFO 折扣/毛利签核判线、VP-Eng 缺 MRD 拦截、Verifier 单项判分），每次改 `presets/` 或换模型一键全量回归；
   - **Tier B · 端到端业务实质质量与盲区补齐**：升级 `snapshots/corpora/company-behavior-cases/cases.json`——在既有 `Rc/Mb/Minefield` 之上补业务实质判据（关键约束命中、数值一致、分歧保留、待确认假设完整），标配**固定人工抽验清单**抓“结构全对但回答不好”；补齐零覆盖的 `cmo`、`quality-loop-producer`、`worker`、`worker-orchestrator`；从真实试用 `/feedback` 持续捞错题回流；严格遵守无 Key 显式阻塞规则。
3. **实证门控的运行态提示词减重（~394 KB）**：
   - 严守 [2026-12-27 rejected Note](../../../notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md)：借助修复后的 Tier A + Tier B 活跑非劣效消融，重点压瘦 `vp-eng`（20.3 KB）与 `ceo`（19.3 KB），把可确定性拦截的约束下沉 `ctx.tools.guard()`，同步观测 `retryMasked` 与 417k token 巨型动议耗时的下降。

### 杠杆 5 · 分阶段路线图（Phase 0 → Phase 2）与退出度量

| 阶段 | 核心交付切片（每片可独立立 Issue 验收） | 明确不做 |
|---|---|---|
| **Phase 0 · 止血与底座换挡** | ① `quality-loop-verifier` `TNR=0.00` 根因解剖与确定性/语义切分救治；② 新建根部 `CODING_STANDARDS.md` 并把 `policy.md §P5` 盲审升级为并行双轴（Spec + Standards）；③ 补齐零实现细节业务领域词表；④ 解耦 `bug-coverage-baseline` 以放行 `Replace, don't layer` | 不新增第 59 门禁；不启动第 9 轮找 Bug；不直接裸删运行态提示词 |
| **Phase 1 · 终结复发缺陷簇与深化 Seam** | ① 复用既有 `Bounded<T>` 收口 6 旁路（见 [二轮勘误](./2026-12-28-round2-primary-source-verification-and-corrections.md)），并补 `Loadable<T>`、`SessionScoped<T>` 与类型化校验错误枚举；② 深化 `C1`（统一待办历史扫描）+ Client 读模型合流 + `C3`；③ 落地 `H1`（拆宿主/per-agent 双辅助）、`H2`（删旧文件账本）、`H3`（唯一账本 commit owner）；④ Expand–Contract 续拆 `cultivation.ts` 与 `company-resources.tsx`；⑤ 对被覆盖浅测执行 `Replace, don't layer` 归并 | 不照搬 `dependency-cruiser` 与路径深度目录大重排 |
| **Phase 2 · AI 评测金字塔与全面减负** | ① 落地 Tier A 秒级原子能力 Seam Eval + Tier B 实质质量断言/盲区 preset 补齐/人工抽验清单；② 在真模型非劣效消融门控下瘦身 `vp-eng` / `ceo` 等运行态提示词；③ 剪枝 `AGENTS.md`、`_backlog/AGENTS.md`、`bug-fix.md` 与 11 份 skills（与全局 Matt Skills 零重叠）；④ 复盘并评估合并冗余仓内元治理门禁 | 无真 Key 时绝不用 Mock 顶替 Tier A/B 远侧证明 |

**5 项不可糊弄的退出度量**：
1. 14 天 `CIRCUIT_BREAKER` 热点数量从 Top 10 多波次显著压低（目标 ≤2），`FixBites` 趋近于 0；
2. 被深化域内 `test → src` 直引比例显著下降（测试收束至公开 Seam）；
3. `verifier-calibration-audit.ts --live --order-swap` 达成 `Youden J >= 0.60 && TNR >= 0.70 && positionFlipRate == 0`（否则诚实退役为代码 + 人工）；
4. Tier A 秒级能力门上线全绿，Tier B 活跑收齐核心题 `repeat=3`（含 `cmo` 等盲区），`pass^3`、token 与耗时相对基线可量化对账；
5. 常驻治理面总字节（`AGENTS.md` + 核心流程文档 + `.agents/skills/`）**净减**，且 `checks/gates/` 始终 ≤58。

## 三、待用户拍板的 Design-Tree Frontier（4 题）

每题已附推荐项，回复确认即可进入升格 Issue：

1. **Q1 · 首战先立哪两张 Issue？**
   - **推荐**：并行立 **（a）`quality-loop-verifier` `Youden J=0` 根因救治与三层切分** 与 **（b）`CODING_STANDARDS.md` 并行双轴审查 + 首个深模块止血切片（如 `Bounded<T>` 收口或 `C1`/`C3`）**，同时暂停“第 9 轮找 Bug”。
   - 备选：先全量清理 Phase 1 架构债，再碰 `quality-loop-verifier`。
2. **Q2 · 如何处理 `bug-coverage-baseline.json` 与 `Replace, don't layer` 的冲突？**
   - **推荐**：引入显式“深 Seam / 编译期不变量承接旧 `BUG-NNN`”声明，允许删除已被覆盖的旧浅层白盒 spec 并同步剪枝覆盖率基线。
   - 备选：维持旧具名守卫只增不删（代价：深化合并继续受阻、测试持续石化）。
3. **Q3 · 全局 ~27 个 Matt Skills 与仓内 11 个 `.agents/skills/` 的边界？**
   - **推荐**：通用工程基本功一律直接调用全局 Matt Skills，仓内 `.agents/skills/` 仅保留 DSH 插件与本仓专属完成定义并做 no-op 瘦身，零正文复制。
   - 备选：将 Matt Skills 内容裁剪拷贝进本仓（代价：双份上下文税且随上游更新必漂）。
4. **Q4 · 对 29/58 元治理门禁与 16 份 `< 40 B` 余量文档的减法策略？**
   - **推荐**：先砍散文 `no-op` 与重复样板、把判断规矩外迁 `CODING_STANDARDS.md` 腾出呼吸空间；Phase 2 稳态后再评估合并冗余元门禁（不提前盲删安全红线）。
   - 备选：立即批量下线部分元治理门禁（风险：丢失现有防漂移护栏）。
