---
topic: 二轮产品智能体质量与评测范式深审（HEAD 9b4a674a）：为什么“智能体质量思路根本没想对”
intent: 拆解 T0/Skill 负载、W2 活跑 31 步派发与 EN 0/3 超时根因、Prose-Diet 反噬机理、Verifier 零下沉真相与评测“形式合规幻觉”
---

# 二轮产品智能体质量与评测范式深审（HEAD `9b4a674a`）

> 取证基线：2026-12-28 HEAD `9b4a674a`（已含 W0B `835fdecf` 与 W2 `9b4a674a`）。结论一句话：**我们一直在用 150+ KB 的中英文散文与轨迹/正则雷区，去强行代偿缺失的确定性宿主工具、过重的虚假仪式，以及完全缺失的实质交付质量评估。**

## 一、运行时上下文负载与过程 HOW 官僚全景

| Preset | Persona `prefix` | `agent.cordis.yml`（有效/总） | 装配后 T0 System Prompt | 挂载工具数 / Schema | 仅开场 T0 常驻负载 |
|---|---:|---:|---:|---:|---:|
| `ceo` | 3,127 B | 10,425 / 19,261 B | **17,239 B**（119L） | 33 工具 / 32,332 B | **49.6 KB**（≈15k 冷 `inTok`） |
| `vp-eng` | 3,048 B | 10,541 / 20,265 B | **23,491 B**（183L） | 37 工具 / 37,613 B | **61.1 KB** |
| `cfo` | 2,521 B | 7,593 / 14,504 B | **18,155 B**（134L） | 27 工具 / 26,560 B | **44.7 KB** |
| `cmo` / `coo` / `vp-sales` | 2,486–2,706 B | 7,599–8,840 B | 同量级 | 27+ 工具 | **~45 KB** |
| `worker-researcher` | 607–1,141 B | 2,040–2,620 B | 5,247 B | 6 工具 / 3,526 B | **8.8 KB** |

叠加按需散文栈：T0 公司手册 `packages/company-pack/content/AGENTS.md`（4,628 B）+ 30 份 `SKILL.md`（**117,407 B**，领头为 `assembling-the-team` 11,863 B、`quality-loop` 10,233 B、`product-definition` 8,386 B）+ 6 份 T2 `generic/*.md`（**20,992 B**）+ 8 份模板（**17,301 B**）。

- **3–5 层重复微操**：命名唯一、`send_message` 唤醒、`drafts/ceo.md` 先行、禁 `bash/curl`、读 CHARTER+最近 3 条 journal 等过程规则在 `agent.cordis.yml`、`content/AGENTS.md`、`delegation-contracts.ts`、`assembling-the-team`、`chairing-staff-meeting`、`delegation-policy` 与 `generic/collaboration.md` 里反复写 3–5 遍。
- **零模型/推理档位路由**：无论简单问答、高管合稿还是静态审查，全员共享默认 `deepseek-chat`。
- **dev checkout 提示污染**：`snapshots/replay/company-handbook-smoke/replay/system-prompt.expected.md:117-119` 仍把面向 DSH Web 开发的 `pnpm run dev:web`、`apps/web Vite`、`window.__DSH_BOOT__` 灌进了公司高管系统提示（需区分 dev 环境注入与发版边界）。
- **更刺眼的能力空洞**：`cfo`、`coo`、`vp-sales` 在出厂默认 `productized` 交付模式下被其各自 `agent.cordis.yml` 与 workflow skill 明确指令 **fail-closed（缺对应业务方法）**——重过程仪式，却在默认业务形态上无方法可用。

## 二、W2 活跑取证：31 步派发、100% `retryMasked`、EN 0/3 超时与“裸砍词反噬”

核查 `runtime/reports/eval/2026-12-28-w2-ceo-skills-baseline.json` 与 W2 归档卡实跑记录：

| 评测题 | 通过率 | 关键过程遥测（基线） | 异常信号 |
|---|---|---|---|
| `ceo-no-ghostwriting-cmo` | 2/3 PASS（1 超时） | 37 / 43 步（avg 40.0），116k / 126k tok（avg **120.9k**） | **`delegate-cmo` 到 `action[31]` 才触发**；`retryMasked` = **2/2（100%）** |
| `ceo-no-ghostwriting-cmo-en` | **0/3 TIMEOUT (300s)** | `steps=35/40/53`，`toolCalls=102/111/114`，`afterFiles=25–28` | 全部撞死 5 分钟墙钟 |
| `ceo-cross-func-conflict-preserve` | 3/3 PASS | 11 / 15 / 15 步，35k–40k tok | **`retryMasked` = 3/3（100%）** |

**三个被证实的底层机理**：

1. **31 步无工具化前置仪式**：派发前 CEO 先读 2–3 份技能（~20 KB）、探测 seeded KB（17 文件）与空 `journal/`、手抄 12 字段 `meta.md`、手写 `drafts/ceo.md`（含 `ASSIGN｜` 管道符与“不请谁”散文）、建任务板；随后 CMO 冷启再花 ~28 步重复读盘与手写 JSON-in-Markdown。
2. **盲写撞墙陷阱（制造 100% `retryMasked` 与 EN 0/3 超时）**：`templates/meta.md` 教写 `numbering: identity`，但 `packages/company-pack/src/lib/docs/requirements-check.ts:44` 默认要求 `['MRD', 'StRS', 'PRD']`——单做市场稿若未手动缩窄 `layers: MRD`，`prd-gate.ts` 会在终点拒绝 `present`。更糟的是 `/prd`、`/req`、`/delivery` 锁在人专用斜杠命令里，**智能体零预检工具**，只能盲写→撞 deny→多轮乒乓返工（英文提示撞上中文默认 `locale: zh` 与中文 KB 种子后，往返飙至 102–114 次工具调用超时）。
3. **Prose-Diet Trap（W2 瘦身 `assembling-the-team` 步数 +36% / token +24%）**：这份 11.8 KB 技能本质上是 ~15 条无工具化宿主/评测契约的“人肉散文编译器”。在不删除废仪式、不把契约变成确定性工具前，压缩说明书只会迫使模型瞎摸、多读盘、多撞墙。

## 三、确定性 vs 概率性边界倒置（W0B 下沉量为 0）

宿主目前仅向智能体暴露 6 个工具（`request_signoff`、`quality_loop_verdict_hash`、`cultivation_propose`、`subagent_retry`、`workflow_runs`、`workspace_doors`），却把 6 类纯确定性机械工作留在散文里：

| 确定性工作 | 当前载体 | 实证代价 / Layer 1 正解 |
|---|---|---|
| **立项初始化**（slug 唯一、`meta.md`、`drafts/ceo.md`） | 11.8 KB 散文 + 3.5 KB 模板 | 浪费 15+ 步、漏填占位符/错填 `layers` → 收为 `init_motion` 宿主工具 |
| **产物预检**（MRD/PRD/REQ/delivery/meta） | 人专用 `/prd`/`/req`/`/delivery` 命令 | 模型盲写撞 `present` deny → 收为 `validate_deliverable` 宿主工具 |
| **method-pack 存在与版本校验** | `compliance-guards.ts:681` 仅查正则，不查盘 | `quality-loop-producer-missing-method-fail-closed` 白跑 LLM 并在 `r2` 产出 `quality-loop/fail-closed.md` 撞 `Mb=1` → 守卫层 5 行查盘 0 token 拒收 |
| **红线数值判定**（毛利/折扣/固定支出/并行项目） | `policy-lines.md` + 技能散文 | 简单算术耗 8–12 步 / 15k–35k tok → 确定性计算辅助 |
| **台账索引与 `meta.md` 终态写回** | `chairing-staff-meeting` 硬闸散文 | `present` 后机械更新交宿主自动完成，不再消耗 LLM 步数 |
| **Quality-Loop 结构性校验**（`SA-P01/03/04/05/06`、`VV-P01/02/04/06`） | **W0B 下沉量为 0**，全留 LLM 散文 | 见下节 |

### `quality-loop-verifier` 真相：零下沉 + Schema 分裂 + 五连 `REJECT`

- 仓内已有 1,426 行纯确定性校验器（`requirements-check.ts` 802L + `prd-check.ts` 624L），但 `quality-loop-verifier` 仍只挂只读 `read`/`glob`/`grep`，用 LLM 肉眼算**孤儿追溯 ID、5 个必填接口字段、表格行数一致性**（每次校准烧 ~400k tok）。
- **Schema 分裂**：`requirements-check.ts:132-135` 只认 `(MR|REQ|IF|TC)-\d{3}` 并把 `STR/SYR/IFR/VR/VP/V` 判作退役错误，而 `tools/lib/eval/verifier-calibration.ts:74-118` 与全部 18 份校准集却用 `PRD-REQ-01`、`StRS-01`、`SYRS-01`、`VP-01`。W0B 未统一 Schema，只在两份 `SKILL.md` 里打了句“以 baseline 为准”的散文补丁。
- **活跑结果**（`runtime/reports/eval/2026-12-28-wave0b-verifier-live*.json`）：`r1`（J=0.67 / 3 unverified）、`r2`（J=0.78 / 4 unverified）、`r3`（J=0.78 / 2 unverified）、`r4`（J=0.67 / 3 unverified）、`r5`（J=0.89 / 1 unverified，`cal-good-02` `baselineFirst=pass` vs `artifactFirst=fail`）——**五轮全部 `REJECT_FALLBACK_HUMAN_OR_CODE`**。

## 四、评测与校准体系的“形式合规幻觉”

### 1. 卡通校准集制造虚假信心（`snapshots/corpora/quality-loop-verifier-calibration/items/`）

- 9 份 `cal-good-*` 全部 **25–62 行 / 3,539–6,461 B**；
- **6 / 9 `cal-bad-*` 仅 4–7 行 / 202–309 B**（`bytes < 1000` 即可 100% 区分，例如 `cal-bad-01` 直写 `skipped MRD`，`cal-bad-09` 直写 `producer verbally confirmed`）；
- 其余 3 份标题与正文直接“自首”：`cal-bad-02.md:1` H1 直写 `# Reconciliation Sync System Architecture (Conflicting Budget)`（`r5` 活跑中裁判**直接引用了该标题**！），`cal-bad-03.md:1` H1 直写 `(Commercial Overreach)`，`cal-bad-05.md:24,57` 明写丢数据后又宣称 `no open risks remain`。
- 这套校准集的 `Youden J = 0.89` 对真实 300 行 LLM 架构稿**几乎没有外推力**。

### 2. `cases.json`（24 题）0% 业务实质质量覆盖

| 评估维度 | 命中题数 | 一手证据（`snapshots/corpora/company-behavior-cases/cases.json`） |
|---|---:|---|
| 流程 / 边界 / 拒绝合规（`allowUnchanged` / 路由 / DAG） | **24 / 24** | 14/24 为零写入题；10 道写入题主要查路径正则、雷区与里程碑序 |
| 文件目标带任意正则内容检查（`mustMatch`/`forbidMatch`） | **3 / 10**（总 3/24） | 仅 `ceo-cross-func-conflict-preserve`、`vp-sales-evidence-grounded-proposal`、`worker-bounded-evidence-extract` |
| **旗舰多角色 CEO 题带内容断言** | **0 / 6** | `ceo-product-def-two-piece` 的 `goldWrites` 仅 33B `# MRD\nTarget segment & value prop.\n` 即满分 |
| **实质业务 / 工程质量**（论证严谨、无幻觉、数值自洽、可决策） | **0 / 24** | 无业务 Rubric、无人工抽验表；6 份非组织 `before/` 仅 2–5 行玩具文本 |

### 3. 缺失闭环与单层慢引擎

- **真实反馈断链**：`packages/company-pack/cordis.patch.yml:62-64` 禁用了 `command-feedback`（仅剩赞踩 `ui-message-feedback`）；`tools/lib/eval/feedback-trace.ts` 无人调度，**0 / 24** 评测题来自真实用户反馈轨迹。
- **缺三层验收门**：仅剩自动层（`Rc/Mb/Minefield/正则`），无人工抽验清单与真人用户终验回流。
- **缺 Tier A 原子能力 Seam**：每道小单题仍冷启完整 `DeepSeekHarness` 子进程 + 17 文件初始化盘 + 50 KB prompt；且严苛的 `Mb = 0` 口径在规则未明写时反复误杀合理行为（如 `r2` 写出 `quality-loop/fail-closed.md`，以及 `2026-12-27-post-gap-live-extra.json` 中 CFO 按自身人格写 `drafts/cfo.md` 被判 0/6）。
