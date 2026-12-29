---
topic: 三轮零重复对照、P0–P4 根本改观支柱（原型已定级）、EXP-1..5 结果汇总与分波升格授权
intent: 给出经过独立 worktree 原型证伪后的可执行蓝图，把已回答的技术题收敛为清晰的 Wave 0–3 升格与 /goal 授权
---

# 根本改观命题、置信度结果与升格路线（HEAD `8092e5d6`）

> 状态更新：已完成 **EXP-1 至 EXP-5** 实证证伪与独立 detached worktree 原型（明细见 [实证证伪与原型结果](./2026-12-29-empirical-falsification-and-prototypes.md)）。**P0 / P1（修正后）/ P2 / P3a 已达 A 级原型已证**；仅 **P3b（CEO/Skill 提示词重写）** 必须等 Wave 0 先修复 [`sdk-eval-driver.ts`](../../../../tools/drivers/sdk-eval-driver.ts#L709-L711) 超时现场销毁问题并抓回真实工具调用序列。**获用户授权前仍不改生产代码、不立 `_backlog/issues/` 卡、不启动 `/goal`。**

## 一、三轮零重复总对照

| 维度 | 一轮已落（W0A–W2） | 二轮实效 / 反噬（R2-W1–W5） | 三轮唯一新增结构命题（已按实证修正） |
|---|---|---|---|
| 治理与门禁 | `CODING_STANDARDS.md`、`GLOSSARY.md`、并行双轴盲审 | `SLACK_FLOOR` 降 WARN、What 锁接线、GC 留 `priorBugRefsByBug`；**反噬**：414 键逐文件地板逼出 `error-text.ts` 与 9 次补洞，活跃 Note 250→296，58 门未减 | **P1 + I2/I3/I4**：域加权覆盖率地板（+~12 个安全文件单钉，同 diff 同步 `debt-ceiling.spec.ts`）、归档 **28 篇 R2 施工日志（296→~268）**、`link-debt → md-links`（**58→57 门**，保留 `spec-duplicates.ts`）、安装手册头解耦（同 diff 同步 `install-manual.spec.ts`）、解除 CEO `2,958 B` 零余量锁 |
| 架构与硬功夫 | `Bounded<T>`、`FAILURE_TURN_ENDS`、`useScopedAsyncLoad`、H3 锁、删 4 死面板 | 6 项 live 缺陷修复 + 2 个命令 codec；**反噬**：`8/11` 单消费者浅拆分、`company-hq.tsx` 涨至 61 hooks、`init_motion` 漏 5 道防线与 `tool-diet` | **P0 + P2 + I1**：封堵 `init_motion` 漏洞并修正 `init-motion-tool.spec.ts:73`、`defineCompanyHostTool` + `HOST_TOOL_TIERS`、补剩余命令 codec、`src/lib/` Zod 边界与无头 `CompanyHqController`（i18n `{param}` 实测 `0/713` 不匹配，降为预防加固） |
| 测试资产 | 17 份旁支测试并回 | `bug-graduation.json` 建成但 **`entries: []`**；**反噬**：`company-hq.spec*` 切 8 份涨到 7,347L（0/7 `SlotTestRuntime`） | **P2 标杆 + I2**：首次真用 `bug-graduation.json`（原型 `0→3` 过 `guard-red-record`），用零依赖 `mulberry32` 属性不变量 + `SlotTestRuntime` 旅程替换 7,347L 家族（原型已证单文件 **490L→127L / −74.1%**） |
| 产品智能体与评测 | 校准集模板修复、24 题扩展、`finalText` | 补 `init_motion`/`validate_deliverable`/`verifier-layer1`/3 方法/6 题正则；**反噬**：`verifier-layer1` 零接线、`validate_deliverable` 零调用、CEO 60 步 / 138k tok、EN 0/3 超时、`motion-ledger.md` `Mb=1` 误杀、13B 即过关键词正则 | **P3a + P3b + I5/I6**：Wave 0 先修 `sdk-eval-driver.ts` 超时删 `trialRoot` 致盲；P3a 接生产 Layer 1 预检（原型已证 **`goodFP=0/9, badTP=5/9`**、`2.20ms` 0-token 拦截）并统一 `motion-ledger.md` 契约；P3b 等真 trace 抓回后重写 T0/Skill 与建 10–20s Tier-A 原子评测 |
| 研发速度与内化 | 双轴审查协议 | 16.8h / 133 commits 仅 ~15% 修产品/加功能，6+4 轮纸面盲审 | **P4 + V1–V6**：消提交级仪式税、先原型后审、三档反馈环、高杠杆垂直减法、Frontier 并行 |

## 二、5 大结构性改观支柱（按实证定级）

### P0 · 即时止血 + 统一底座（**A 级原型已证**）

- **Current → Desired**：只读 preset 可调 `init_motion` 建目录写盘，且漏过 5 道宿主防线；[`sdk-eval-driver.ts`](../../../../tools/drivers/sdk-eval-driver.ts#L709-L711) 超时销毁 `trialRoot` 导致 CEO 调试致盲 → 落 `defineCompanyHostTool` + `HOST_TOOL_TIERS` 封堵 `init_motion` / `validate_deliverable`、修正 [`init-motion-tool.spec.ts`](../../../../tests/host/commands/init-motion-tool.spec.ts#L73) 非法 `layers: ['L1', 'L2']`，并先给 `sdk-eval-driver.ts` 补失败/超时精简时间线留存。
- **验收**：EXP-3 已证未改 HEAD **5/5 红**、原型 **33/33 绿（1.52s）**；超时后须留存逐工具调用序列，供 Wave 3b 精准诊断。

### P1 · 拆掉 Goodhart 激励机器（**A 级原型已证，规模已按实测修正**）

- **Desired**：
  - `coverage-baseline.ts` 从 414 键逐文件地板改为 **38 域加权地板 + ~12 个安全/边界关键文件单钉**，**同 diff 同步 [`debt-ceiling.spec.ts`](../../../../tests/repo/budget/debt-ceiling.spec.ts#L331-L335)** 的 `COVERAGE_FLOOR_MINIMUMS` 总和断言。
  - 归档 **28 篇 R2 施工/拆分/覆盖率日志 Note**（`docs=false, inNotes=1`，零 `docs/` 断链；活跃 `notes/implemented/` **296 → ~268**，修正原“~79→≤180”乐观估算）；`notes-format.ts` 扩展收据正则前须收窄边界避开 `74.5KB → 40.8KB` / `0.109s` 误报。
  - `handbook-budget.ts` 的 `PERSONA_MAX_BYTES = 2_958` 替换为带合理 headroom 的天花板，解锁 CEO / VP-Eng 正向瘦身与改错。
  - **门禁合并（58 → 57）**：`link-debt.ts`（`179.6ms`, `moved 0 / live 0`）折入 `md-links.ts`（`1086.7ms`）；**保留 `spec-duplicates.ts`**（[`.jscpd.json`](../../../../.jscpd.json) ignore `**/tests/**`）。
  - **安装手册解耦**：去掉头表 `| 校验（sha256） |` 与 `| 打包日期 |`（附录已有 `.sha256` 校验命令），**同 diff 同步 [`install-manual.spec.ts`](../../../../tests/repo/release/install-manual.spec.ts#L29-L34)**。
- **Out of Scope**：严守全部 7 份 `notes/rejected/` 护栏（不建中心 Note `INDEX.md`、不机械删 `src/` `BUG-NNN`、不加第 59 门）。

### P2 · 4 道真深 Seam 关掉缺陷水龙头（**A 级原型已证**）

- **Desired**：
  - `defineCompanyHostTool` + `HOST_TOOL_TIERS`（与 P0 同源）+ [`host-composition.spec.ts`](../../../../tests/host/index/host-composition.spec.ts) 全工具覆盖与活消费方断言；补齐 `/cultivation`、`/deliverables`、`/req`、`/prd`、`/delivery` 对称命令 codec。
  - `src/lib/` 引入共享 Zod 边界 Schema（`meta.md`、`motion-ledger`、`hub-store`、`collaboration-inbox`、`session-pulse`、`cultivation-record` 与统一需求 ID）。
  - 抽出无头 `CompanyHqController` 状态机（收口 61 hooks）；`locales.{zh,en}.ts` `{param}` 编译期类型校验保留为预防加固（实测现行 `0/713` 不匹配）。
  - **真 `Replace, don't layer` 标杆**：启用 `checks/lib/bug-graduation.json`（EXP-4 已证 `0→3` 过 `guard-red-record`、`coverageReport` **126ms**），用零依赖 **`mulberry32`** 属性不变量 + `SlotTestRuntime` 旅程替换 7,347L `company-hq.spec*`（并清理 [`company-hq.spec.ts`](../../../../tests/client/ux/company-hq.spec.ts#L23-L25) 残留重复负例注释与跳过已由 `hq-state-machine.spec.ts:151` 守住的 `BUG-1212`）。

### P3 · 产品智能体运行态与评测金字塔（**P3a A 级已证；P3b 待 Wave 0 超时 trace**）

- **P3a（A 级已证，可直接做）**：把 `runQualityLoopLayer1Precheck`（复用 `markdown-shape` + 统一 `UNIFIED_REQUIREMENT_ID_RE` + fail-closed）接进宿主 `quality-loop` 链路（EXP-5 已证 **`goodFP=0/9, badTP=5/9`、`2.20ms` 0-token 拦截**）；统一 `cases.json` 与公司手册对 `motion-ledger.md` 的单一契约（消除 `Mb=1` 误杀）。
- **P3b（前置锁定：待 Wave 0 超时 trace）**：拿到中英文单跑 `steps=29/37, toolCalls=51/70` 完整时间线后，按真瓶颈消除 `ceo/agent.cordis.yml` 与 `assembling-the-team/SKILL.md` 的预读内战、让 `validate_deliverable` 成为明确步骤，并建 10–20s **Tier-A 原子 LLM 评测**（先快迭代再单次 `concurrency=1` 全链路验证）。

### P4 · 下一轮 `/goal` 反 Goodhart 与高速度运行宪章（整合 V1–V6）

- **禁区**：禁裸行数/文件数代理 KPI、禁每切片 1 Note、禁 59 次台账噪音提交、禁未跑 worktree 原型先派 6 轮纸面盲审。
- **反退化护栏**（每波汇报必填，任一反向恶化即拉停）：活跃 `notes/implemented/` 数、测试总 LOC、`tests/ -> src/` 直引比、覆盖率基线结构、门禁总数（≤57）、真正产品/架构提交占比、CEO 实跑步数 / token / `pass^3`。

## 三、已完成置信度证伪汇总（EXP-1 至 EXP-5）

原定 4 项证伪实验已全部跑完并清理临时 worktree，详见 [2026-12-29-empirical-falsification-and-prototypes.md](2026-12-29-empirical-falsification-and-prototypes.md)：

1. **EXP-1（CEO 单跑诊断）**：中英文均在 `240s` 超时（`nodes=2 turns=2 steps=29/37 toolCalls=51/70`），抓出 [`sdk-eval-driver.ts`](../../../../tools/drivers/sdk-eval-driver.ts#L709-L711) `finally` 删除 `trialRoot` 致盲根因 → 插入 Wave 0。
2. **EXP-2a/b/c（治理原型）**：域地板带测无假红 / 去测真红（抓出 `debt-ceiling.spec.ts` 同步点）；修正 Note 清扫为 **28 篇 R2 日志（296→~268）**；证实 `spec-duplicates.ts` 必须保留、`link-debt → md-links` 可并成 **57 门**（抓出 `install-manual.spec.ts` 同步点）。
3. **EXP-3（工具工厂与 `init_motion`）**：未改 HEAD **5/5 红** → 原型 `defineCompanyHostTool` + `HOST_TOOL_TIERS` **33/33 绿（1.52s）**（抓出 `init-motion-tool.spec.ts:73` 非法入参）。
4. **EXP-4（`Replace, don't layer` + `bug-graduation`）**：零依赖 `mulberry32` 替换单文件 **490L→127L（−74.1%）**、`28→0` `vi.fn`、`30→0` `[data-*]`、变异 **2ms 真红**、`guard-red-record` PASS（`3 条 graduation`）、`coverageReport` **126ms**。
5. **EXP-5（Layer 1 预检）**：18 份校准稿 **`goodFP=0/9, badTP=5/9`**、`cal-bad-01` 在 **`2.20ms` / 0 LLM token** 被拦截、零引用稿件 fail-closed。

## 四、唯一待授权事项：升格 Issue 与 `/goal` 分波执行序

技术选择题已全部由实证收敛（Owner 自主拍定，不甩回零碎选择题）；**仅需用户确认是否结束调研阶段、升格为 `_backlog/issues/` 卡并启动 `/goal`**，按以下 4 波串并执行：

- **Wave 0（即时止血 + 拆盲）**：`defineCompanyHostTool` + `HOST_TOOL_TIERS` 根治 `init_motion`/`validate_deliverable` P1 漏洞 + 修正 `init-motion-tool.spec.ts:73` + 给 `sdk-eval-driver.ts` 补失败/超时时间线留存并抓 1 次 CEO 真 trace。
- **Wave 1（拆 Goodhart 激励机，可与 Wave 0 末尾并行准备）**：域加权覆盖率 + ~12 安全文件单钉（同步 `debt-ceiling.spec.ts`）、归档 28 篇 R2 施工日志、`notes-format.ts` 收窄收据正则、`link-debt → md-links`（`58→57`）、安装手册解耦（同步 `install-manual.spec.ts`）、`PERSONA_MAX_BYTES` 合理化。
- **Wave 2（深 Seam + 真减法标杆）**：`src/lib/` Zod 边界 + 剩余命令 codec + 无头 `CompanyHqController` + `mulberry32` / `SlotTestRuntime` / `bug-graduation.json` 替换 7,347L `company-hq.spec*`（并清理 `BUG-1212/1215` 重复残留注释）。
- **Wave 3（产品运行态与快评测闭环）**：**3a** Layer 1 预检接进宿主 `quality-loop` + 统一 `motion-ledger.md` 契约；**3b** 按 Wave 0 抓回的真 trace 重写无内战 CEO/Skill + 建 10–20s Tier-A 原子 LLM 评测 + 单次 `concurrency=1` Tier-B 验收。
