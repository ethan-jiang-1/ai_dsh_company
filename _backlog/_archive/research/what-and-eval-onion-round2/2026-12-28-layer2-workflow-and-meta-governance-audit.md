---
topic: 二轮流程、门禁与元治理税深审（HEAD 9b4a674a）：为什么 W0A/W2 还没拆掉官僚引擎
intent: 量化产品代码与治理资产的投入倒挂，剖析 58 门结构、doc-budget 双向夹具、_dist 手册噪音、失联的 W0A 文件、漂移的 250 篇 Note 及 Matt 深层增量拼图
---

# 二轮流程、门禁与元治理税深审（HEAD `9b4a674a`）

> 取证基线：2026-12-28 HEAD `9b4a674a`（post-W0A `dc31cba0` & W2 `9b4a674a`）。

## 一、投入倒挂全账：元治理资产已大于产品本体

| 平面 | 文件数 | 行数 | 字节 | 对产品比例 |
|---|---:|---:|---:|---:|
| 产品源码 `packages/company-pack/src/` | 275 | 70,939 | 3.19 MB | 1.0× |
| 产品 presets/content | 124 | 5,876 | 0.40 MB | 0.13× |
| **维护与治理 TS**（`checks/`+`tools/`+`probes/`） | **295** | **81,399** | **3.63 MB** | **1.14×** |
| **测试代码**（`tests/`） | **508** | **151,428** | **7.35 MB** | **2.30×** |
| **Markdown 治理/记忆/归档语料** | **~1,001** | — | **~8.74 MB** | **2.74×** |

*(单文件体量例证：`checks/lib/company-static-audit.ts` 165.4 KB、`checks/lib/backlog-liveness.ts` 39.3 KB、`checks/gates/cordis-health.ts` 44.7 KB、`checks/gates/company-root-carriers.ts` 31.9 KB。)*

### 58 道门禁精确盘点（`checks/gates/*.ts`：9,800 LOC / 518,239 B）

| 类别 | 数量 | 占比 | 字节占比 | 代表门禁 |
|---|---:|---:|---:|---|
| **A. 元治理 / 簿记 / 文档 / Backlog / Notes / 自查** | **24** | 41.4% | 36.1% | `backlog-liveness`、`fix-evidence`、`notes-{tree,format,supersession,archive-seal}`、`proposals`、`doc-budget`、`doc-taxonomy`、`md-{utf8,links}`、`link-debt`、`bare-path`、`retired-path`、`layout-block`、`nav-count-claims`、`command-refs`、`script-{index,triggers}`、`guard-red-record`、`gate-wiring`、`naming-contract`、`surface-coverage`、`spec-duplicates` |
| **B. 仓 / 安全 / 本地工作区卫生** | **5** | 8.6% | 6.8% | `gitignore-shape`、`tracked-{portability,secrets}`、`security-scan`、`ledger-participation` |
| **小计：非产品行为元治理与卫生（A+B）** | **29** | **50.0%** | **42.9%** | — |
| C. 发布 / 打包 / Vendor / 快照鲜度 | 9 | 15.5% | 17.2% | `vendor-pin`、`pack-shape`、`release-ready`、`dist-{manual,freshness}`、`dev-product-parity`、`replay-scene-liveness`、`ui-expected-freshness`、`tests-literals` |
| D. 产品架构与 Cordis/Preset 接线 | 8 | 13.8% | 25.5% | `client-halves`、`src-layering`、`cordis-health`、`company-root-carriers`、`presets`、`preset-{required-config,row-deps}`、`handbook-budget` |
| E. 随包内容与领域一致性 | 12 | 20.7% | 14.4% | `roster-consistency`、`company-skeleton`、`base-clean`、`generic-clean`、`content-{manifest,single-home}`、`product-type-sources`、`delivery-mode-sources`、`method-contract`、`pack-content-paths`、`seed-integrity`、`shipped-links` |

`MAX_GATES = 58` 的副作用是**文件塞爆效应（Goodhart）**：文件数不增，但规则不断往 `cordis-health.ts`（1,127L）、`company-root-carriers.ts`（643L）、`nav-count-claims.ts`（塞 4 条无关检查）和 `company-static-audit.ts`（165.4 KB）里堆叠。

## 二、W0A / W2 仍未撬动的 6 处流程与治理病灶

### 1. 左端 What 锁根本没进真工作流模板

一轮蓝图承诺强制写入的 4 项 Behavioral What（`Current -> Desired`、详尽失败路径 User Stories、具名 Schema/硬不变量、预约定公开 Seam + 1 行权衡与 `Out of Scope`），在 HEAD `9b4a674a` 落地为 **0**：

- [`_backlog/issues/README.md`](../../../../_backlog/issues/README.md)（6,988 B）模板仍以卡片状态机簿记为中心（`status`/`立卡｜状态｜类型｜毕业｜可关闭`/`结论/去向`/`## 事实与读者`/`## 抽象度`），缺少 Failure-Path User Stories、Schema & 硬不变量、Pre-Agreed Seam + 1 行权衡。
- [`notes/proposed/AGENTS.md`](../../../../notes/proposed/AGENTS.md) 仅要求 `批准：` + `问题/提案/备选/验收/风险`。
- [`docs/policy.md`](../../../../docs/policy.md) §P1 的“长程 goal 目标写法”只写了过程控制（两形态、三类停止条件、一提交一条），未挂任何 What 契约要求。
- [`_backlog/README.md`](../../../../_backlog/README.md)（21,552 B）仍维护 5 道门 × 双轨 × 21 次状态转移；[`_backlog/bugs/README.md`](../../../../_backlog/bugs/README.md) 在空队列状态下仍保留 25 行“第十轮修复交接”历史流水表。

### 2. W0A 新建的 `CODING_STANDARDS.md` 与 `GLOSSARY.md` 近乎摆设

全仓 `rg` 实测活跃引用数：

- [`CODING_STANDARDS.md`](../../../../CODING_STANDARDS.md)（38L / 3,528 B）：**仅 2 处活跃引用**（`AGENTS.md:13` 与 `docs/policy.md:81`）。**未链入** `.agents/skills/close-out-definition/SKILL.md`、`docs/guides/dev-loop.md` 或 `_backlog/methods/validation-judgment.md`。
- [`GLOSSARY.md`](../../../../GLOSSARY.md)（35L / 3,950 B）：**仅 1 处活跃引用**（`AGENTS.md:13`）。在 `docs/policy.md`、`dev-loop.md`、`_backlog/`、全部 11 份 `.agents/skills/` 中引用均为 **0**；更糟糕的是，`_backlog/methods/requirements-elicitation.md:39` 仍明文写着 *"Do not create parallel glossary or ADR directories"*，直接反驳 W0A 的根 `GLOSSARY.md`！

### 3. `doc-budget.ts` 的双向夹具（`[80%, 95%]` 字节死廊）

`checks/gates/doc-budget.ts`（第 37–100、152–160 行）对 52 份文档同时施加高红线（`HEADROOM_FLOOR = 0.05`）和**低红线（`SLACK_FLOOR = 0.20`）——把文档删精简过 20% 居然直接判 `FAIL`！** 现盘实测：

- **39 / 52（75.0%）** 距高红线 `≤ 300 B`：`docs/contracts/data-model.md` **仅余 4 B**、`docs/testing.md` **仅余 9 B**、`tests/AGENTS.md` 18 B、`docs/contracts/runtime.md` 19 B、`docs/README.md` 21 B、`docs/contracts/host-and-lib.md` 24 B。
- **9 / 52** 距低红线 `≤ 300 B`：`notes/implemented/AGENTS.md` 距低红线仅 **8 B**（整条合法带宽度 102 B）、`notes/archived/AGENTS.md` 仅 **13 B**。
- 后果：每次正常合同修正都沦为“削字高尔夫”或改 `doc-budget.ts`（TS 迁移后已动 10 次），制造电报体黑话且直接阻挠文档瘦身。

### 4. `_dist/安装手册.md` 忙活提交引擎

`tools/release/export-dist.ts:159-174` 把**墙钟日期**与**gitignored 本地 `.tgz` sha256** 直接写入唯一 tracked 文件 `_dist/安装手册.md`，再由 `checks/gates/dist-manual.ts:97-105` 与 `checks/gates/dist-freshness.ts:124-135` 强锁。Git 历史实测：**125 次提交触碰该手册，其中 20 次是只改这一份文件的孤立噪音提交**（包括跨午夜仅改 `2026-12-27 → 2026-12-28` 一行的 `d4272613`）。

### 5. 66.9 KB 过期 `_backlog/methods/`、技能重复与零作用门禁

- `_backlog/methods/` 共 10 文件 **66,941 B**，其 `README.md:61-75` 仍钉着旧外部 fork `ethan-jiang-1/skills` commit `fad900074ddc...`，重写全局 Matt Skills 并强行导回卡片状态机（`issue-to-note.md` 单篇 12.6 KB）。
- `.agents/skills/`（11 份 / 49,649 B）：W2 后仍有 **~18.1 KB** 跨文档逐字重复（`agent-note-definition`、`notes-consistency-audit`、`capability-addition-definition`、`close-out-definition` 重复 `notes/README.md` / `content-charter.md` / `dev-loop.md`），且 **7/11** 仍保留已由 hook/gate 机械强制的 P0 样板。
- 零收益或重复门禁：`checks/gates/link-debt.ts` 锁定 `{"moved": 0, "live": 0}` 已满月（重复 `md-links.ts`）；`checks/gates/ledger-participation.ts` 扫描 gitignored 本机盘（CI 恒 `SKIP`）；`checks/gates/spec-duplicates.ts` 仅做整文件 SHA-256 去重（被 `pnpm dup` 覆盖）；`guard-red-record.ts` / `gate-wiring.ts` / `script-triggers.ts` 仅查注释正则（`gate-wiring.ts:31-33` 自认“留证行是声明，可以被写成假话”）；`backlog-liveness.ts` 去缓存后每轮 `verify` / `push` 重扫归档卡与 `git log`。

### 6. `notes/implemented/` 沦为漂移施工日志库且查询工具失灵

全量扫描活跃 `notes/implemented/`（**250 篇 / 1.68 MB**，另 `notes/archived/` 257 篇 / 1.68 MB）：

- **主题与增速倒挂**：`process/` **100 篇（40.0%）**；仅 **98/250（39.2%）** 的 `Owns:` 指向产品代码/内容，**152/250（60.8%）** 归元工具/门禁/脚本/测试。2026-12 月单月新增 **149 篇（≈5 篇/天）**。
- **施工日志污染**：**65/250（26.0%）** 标题含 wave/slice/phase/round/closeout/alignment（含已被 DSH 0.3.0 取代的 `0.2.2 slice1..4` 日志）。
- **大面积漂移与硬塞链接**：`pnpm notes:drift` 报 **178/250（71.2%）** 的 `Owns:` 目标在 Note 更新后又被修改；**101/250（40.4%）** 不在任何 `docs/` 可达链上，全靠 `note→note` 互链勉强绕过 `orphansAnyDoc === 0`，同时把 22 条 Note 链接硬塞进紧绷的 `docs/testing.md`、16 条塞进 `delegation.md`、15 条塞进 `client-ui.md`。
- **`pnpm notes:for` 排序与截断失灵**（`probes/analyze/notes-audit-probe.ts:242-377`）：档内按字母升序（最老排最前）且硬截断 12 条；实测查 `src/host`（64 篇）截断隐藏 52 篇、查 `docs/policy.md`（29 篇）隐藏 17 篇、查误指的宿主入口路径 `host/index.ts` 直接返回 **0 篇**。

## 三、Matt Pocock 全套深层拼图补齐与 `notes/rejected/` 护栏边界

### 严格尊重的 7 条活跃 `notes/rejected/` 护栏

1. [`2026-10-04-parallel-adr-dir-and-generated-note-index.md`](../../../../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md)：禁建中心 Note `INDEX.md`、`Domain:` frontmatter 头或平行 ADR 目录（只改良终端查询视图 `notes:for`）。
2. [`2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md`](../../../../notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md)：禁机械剥除 `src/` `BUG-NNN` 注释、禁影子字节常数、禁一刀切禁 `void <err>`、禁同模型辩论替代活跑非劣效证明。
3. [`2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md`](../../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)：禁把 diff-mutation 塞进秒级 `pre-push` 或把归档回退必红做成默认卡闸。
4. 产品架构/功能 4 条红线：不建账号/RBAC 层、不引 Redis 锁、禁运行时自改技能、不增第 3 档 `worker-workflow`。

### 一轮尚未消化的 4 块 Matt Pocock 高杠杆拼图

- **Spec / Ticket 漂移退役机制**（`mattpocock-skills/_faq_on_digest/11_spec-accumulation-context-rot-and-direction-drift/`）：写入防膨胀不够，方向重画后必须给被覆盖的旧 spec/wave-log 明确 `superseded by` 或关闭归档，消除“到底按哪份判”。
- **Agent-First 代码库 7 法则**（`mattpocock-skills/_faq_on_digest/13_source-file-length-in-ai-coding/agent-first-best-practices.md`）：200–600 行高内聚单文件、受控局部重复胜过过早薄抽象、报错信息自带修复指引、定时清熵对抗多轮迭代 Slop 累积（直接支撑拆分 `company-resources.tsx`、`cultivation.ts`、`company-hq.tsx`、`locales.ts`）。
- **Phase Boundary 五选一与 Smart Zone**（`mattpocock-skills/_for_coding_agents/04-slicing-and-context/phase-boundaries.md`）：只在阶段边界决策 `Continue / /clear / /handoff / subagent / /compact`，避免中途压缩压平关键取舍。
- **Observed-Failure Bar 与拆淤积检查**（`mattpocock-skills/_for_coding_agents/05-agent-docs-and-retro/`）：新增规则必须同时过“实测失败 + 不可组合”双门槛，并主动拆除过期/高误报/零收益检查（例如 `link-debt.ts` 与 `doc-budget` 的 `SLACK_FLOOR`）。
