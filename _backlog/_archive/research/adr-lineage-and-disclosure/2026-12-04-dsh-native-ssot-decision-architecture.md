---
topic: 本仓 ADR 全面落地蓝图：完整吸纳 vendor/dsh 原生 SSOT 与兄弟仓定案，融合三边点查、首批 5 篇 rejected 示范、25 条纯归档 D 号清偿与四切片方案
intent: 给出零盲区、可直接按 issue 落地的 SSOT 三层边界、ADR 找法协议、6 域 D1–D80 重排与活载体补全、并门判据与防雷表、doc-budget 余量方案及四切片执行计划
---

# 本仓 ADR 全面落地蓝图：完整吸纳 `vendor/dsh` 原生 SSOT 与融合本仓特殊机制

> 本蓝图承接一手诊断与历史考古报告 [2026-12-04-adr-lineage-and-progressive-disclosure.md](2026-12-04-adr-lineage-and-progressive-disclosure.md)，完整吸纳上游 `vendor/dsh` 原生哲学与兄弟仓 `ai_dsh_deep_research` 的 ADR 定案，并逐项解决本仓全部 8 处机制耦合与盘面特殊性。可执行实施票见问题卡 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)。

---

## 1. 架构定案与否决路线（SSOT 铁律）

| 维度 | 否决方案 A：平行 `docs/decisions/<domain>.md` + 文件内 `Domain:` 头 + 生成式 `INDEX.md` | **定案方案 B：回归 `vendor/dsh` 原生 SSOT + `docs/decisions.md` 6 域宪法化 + 融合本仓三边 `notes:for`** |
|---|---|---|
| **Single Source of Truth** | 在 `docs/contracts/` 与 `notes/` 间夹出第三套按域 ADR 体系，三方同步债极高 | **严格单一事实源**：现行合同与域入口 = `docs/contracts/*`（及顶层合同）；唯一 ADR 正本 = `notes/`；跨切面宪法短锚 = `docs/decisions.md` |
| **与 `vendor/dsh` 兼容** | 正面违背上游三项既定裁决（删除生成索引、否决文件内分类头、无中央大表） | **完全同构**：仓根 `.rgignore`、合同原地直链 Note、核心负知识不论年龄留活跃、零 `INDEX.md`、不动四行头 |
| **增长与预算** | 单域生成区持续膨胀，且击穿 `doc-taxonomy` 深度 2 / 顶层 6 文件硬约束 | **源头刹车**：日常决策不再占 D 号，自然随 `docs/contracts/*` 挂靠 + `notes/` 代谢归档 + `notes:for` 现算 |
| **渐进式披露** | 改代码需看合同 → 再跳 `decisions/<domain>.md` → 再跳 Note | **少跳一次**：改哪域读哪份合同即见本域核心 `implemented/` 与全部 `rejected/`；按文件路径跑 `pnpm notes:for <path>` 一秒直出主 owner 与禁区 |
| **兼容性与迁移成本** | 须改写 122 篇旧 Note 头部、维护生成器、击穿 `#dN` 与 1,599 处 `D#` 简称 | **极轻、零断链**：不动 122 篇旧 Note 头部、不动 248 篇 `notes-archive-seal` 冻结件、`D1–D80` 全部锚点零改写 |

> **唯一重议触发（登记至 `_backlog/triggers.md`）**：严格执行新 D 号跨切面准入后，若 [docs/decisions.md](../../../../docs/decisions.md) 仍突破 **32 KB**（约 100 条活跃宪法 D 号）且单页 6 域分节已明显影响冷启动扫描效率，才重议按既定 6 域小节做 1-to-1 机械拆分（仍不建 `notes/` 集中 `INDEX.md`）。

---

## 2. 完整设计（六大咬合模块 + 本仓全量门禁排雷）

### 2.1 三层唯一家（零双源）

| 层 | 载体 | 唯一拥有的事实 | 维护边界 |
|---|---|---|---|
| **现行合同与域级入口** | `docs/{architecture,testing,policy}.md` · 13 份 `docs/contracts/*.md` | 当前行为、不变量、架构边界；以及**指向本域核心 `notes/implemented/` 与全部活跃 `notes/rejected/` 的极短链接指针** | 只放一行边界 + 相对链接指针，**绝不复述**备选推理正文；严守 `doc-budget` 5% headroom 与 `nav-count-claims` 禁计数 |
| **唯一 ADR 正本** | `notes/{proposed,implemented,rejected}/<class>/*.md`（+ 封存 `archived/`） | 完整 `## 问题`、`## 决定`/`## 提案`、`## 备选方案`、`## 后果`/重启条件与验证指针；`implemented` 具三边 | 沿用 `notes-tree` + `notes-format` + `notes-archive-seal`；不加 `Domain:` 头、零 `INDEX.md` |
| **跨切面宪法短锚** | [docs/decisions.md](../../../../docs/decisions.md) | 跨多域、需短码高频引用的宪法级决定（承接 `D1–D80` 锚点零断链），**按 6 域分节**，每条现行 D 号**必带 ≥1 条非冻结活载体链接** | **新决策默认只写 Note + 挂靠合同页，不再新开 D 号**；`ledger-routing` 守形状与单格密度，不设总字节死顶 |

### 2.2 全仓统一的「ADR 标准找法协议」（融合 `pnpm notes:for`）

全仓人读入口、agent 常驻指令、推敲区与开发技能统一说同一套话（≤ 2 跳直达正反理由、彻底免疫词汇漂移）：

1. **① 先查受影响域的现行合同页 + 按路径点查**：打开 `docs/contracts/*.md` 或 `docs/{architecture,policy,testing}.md`，顺手看清该页挂出的本域核心 `notes/implemented/` 与**全部本域 `notes/rejected/` 禁区**；若改具体源码/preset/门禁文件，同步跑 **`pnpm notes:for <path>`** 按 `Owns` 精确拿主 owner 与 `rejected/` 护栏。
2. **② 扫 `docs/decisions.md` 对应领域小节 + 扫 `notes/rejected/` 目录树**：定位到 6 域之一速览跨切面宪法短锚；提新方案或改架构前扫一眼 `notes/rejected/` 目录树（活跃否决件极少，3 秒全览标题与 `Status:` 裁决，免疫换词漏检）。
3. **③ 默认范围搜活跃 `notes/`（历史考古才显式查 `archived/`）**：仓根 `.rgignore` 默认屏蔽 `/notes/archived/`，常规检索直达高信噪 `implemented/`、`rejected/`、`proposed/`；仅追溯旧 D 号历史快照时显式搜 `notes/archived/` 或运行 `pnpm notes:for <path> --archived`。

### 2.3 首批 5 篇 `notes/rejected/` 历史示范件规格（Slice 1 落地）

每篇严格遵循 [notes/README.md](../../../../notes/README.md) §五与 `notes-format` 规范（头四行逐字 `# Agent Note: <标题>` / 空行 / `Status: rejected — <一行原因>` / 空行；正文统一采用完整现代骨架：`## 问题` → `## 提案` → `## 否决理由与证据` → `## 备选方案` → `## 重启条件` → `## 历史出处`；冻结 `notes/archived/` 源件一字节不动，仅作历史出处引用）：

1. **`notes/rejected/architecture/<2026-09-29-redis-writing-collab-locks>.md`**（规划路径，Slice 1 落盘）
   - 裁决：`Status: rejected — 引入 Redis（SET NX EX 锁 + Streams）把唯一事实源劈成两半且属上游两连否的 TTL 租约家族；改以原生 fs-observation-policy + 占位认领 + 版本核对替代`
   - 挂靠活合同：`docs/contracts/multi-human.md` · `docs/contracts/data-model.md`
2. **`notes/rejected/feature/<2026-09-24-runtime-self-modifying-skills>.md`**（规划路径，Slice 1 落盘）
   - 裁决：`Status: rejected — 禁止分身运行时直接改写 pack/方法层 skill 或自动自评升级；仅允许分身提案、人侧 /cultivation 命令采纳`
   - 挂靠活合同：`docs/contracts/cultivation.md`
3. **`notes/rejected/architecture/<2026-09-26-dsh-user-account-and-permission-layer>.md`**（规划路径，Slice 1 落盘）
   - 裁决：`Status: rejected — 不在 DSH 之上自造账号体系、权限模型、client/server 多服务或客户端身份过滤层；多人协作走共享盘 + 各自开根会话门`
   - 挂靠活合同：`docs/contracts/multi-human.md`
4. **`notes/rejected/feature/<2026-11-09-worker-workflow-profile>.md`**（规划路径，Slice 1 落盘）
   - 裁决：`Status: rejected — worker-workflow 子档在真模型 P-K 实测中采用不稳定（多次正确挂 preset 却直接回文本不跑 workflow），整片回退不发布`
   - 挂靠活合同：`docs/contracts/delegation.md` · `docs/contracts/presets.md`
5. **`notes/rejected/process/<2026-10-04-parallel-adr-dir-and-generated-note-index>.md`**（规划路径，Slice 1 落盘）
   - 裁决：`Status: rejected — 否决集中生成式 Note INDEX.md、文件内 Domain 头与平行分域 ADR 目录；遵循 vendor/dsh 原生 SSOT（合同挂链 + 活跃目录树 + notes:for）`
   - 挂靠活合同：`docs/AGENTS.md` · `docs/decisions.md`

### 2.4 `docs/decisions.md` 6 域重排 + 25 条纯归档 D 号活载体补全（Slice 2 落地）

#### 六域划分（72 现行行 = 73 D 号 + 6 退役行 = 7 D 号，合计 `D1–D80` 零遗漏零重复）

| # | `### <领域>` 小节 | 收录现行 D 号（行数） |
|---|---|---|
| 1 | `### 总架构、包形态与运行边界` | `D1, D3, D5, D7, D9, D12, D14, D17, D41, D46, D51, D52, D53`（13 行） |
| 2 | `### 角色、委派协作与培养` | `D2, D4, D8, D16, D18, D25, D43, D57, D58, D60, D61`（11 行） |
| 3 | `### 数据、交付物与 Web 客户端` | `D6, D20, D22, D44, D67, D69`（6 行） |
| 4 | `### 验证、Eval 与测试资产` | `D15, D40, D73, D74, D75, D76, D78, D80`（8 行） |
| 5 | `### 维护面、发布与仓库卫生` | `D27, D42, D54, D55, D63, D64, D65, D66, D68, D72, D77`（11 行） |
| 6 | `### 工程治理、文档与 Backlog/Notes` | `D10, D13, D23+D24, D26, D28, D29, D30, D31, D32, D33, D34, D36, D37, D38, D39, D47, D49, D50, D56, D62, D70, D71, D79`（23 行） |

#### 25 条零活载体现行 D 号的 `doc-taxonomy` 合规活载体映射（绝不链 `_backlog/`）

（原 `archived/` Note 可作为历史出处保留在旁，或由活载体承接；下表确保每条均至少 1 条非冻结且不触发 `doc-taxonomy` 的活链接）：

| D 号 | 补附活载体（相对 `docs/`） | D 号 | 补附活载体（相对 `docs/`） |
|---|---|---|---|
| `D15` | `./testing.md` · `./guides/dev-loop.md` | `D42` | `./contracts/release.md` |
| `D20` | `./contracts/demo.md` · `../checks/audit/deliverables-check.mjs` | `D44` | `./contracts/data-model.md` · `./contracts/client-ui.md` |
| `D22` | `./contracts/client-ui.md` | `D46` | `./contracts/repo-hygiene.md` |
| `D25` | `./contracts/cultivation.md` | `D47` | `./policy.md` · `../notes/implemented/process/2026-11-30-backlog-note-handoff-boundary.md` |
| `D27` | `./contracts/release.md` | `D51` | `./contracts/profile.md` · `./contracts/data-model.md` |
| `D28` | `./AGENTS.md` | `D57` | `./contracts/content-charter.md` · `../notes/implemented/architecture/2026-11-13-prd-headings-definition.md` |
| `D31` | `./policy.md` · `../notes/implemented/process/2026-11-02-backlog-five-gates.md` | `D58` | `./contracts/delegation.md` · `../notes/implemented/architecture/2026-11-09-presets-delegation-model.md` |
| `D32` | `./policy.md` · `../notes/proposed/AGENTS.md` | `D70` | `./AGENTS.md` · `./policy.md` |
| `D33` | `../checks/gates/backlog-liveness.mjs` · `../notes/implemented/process/2026-11-02-backlog-five-gates.md` | `D72` | `./testing.md` · `./guides/repo-handoff.md` |
| `D37` | `./AGENTS.md` · `../checks/gates/doc-taxonomy.mjs` | `D75` | `./testing.md` · `../.agents/skills/agent-eval-definition/SKILL.md` |
| `D39` | `./policy.md` · `../.agents/skills/close-out-definition/SKILL.md` | `D76` | `./policy.md` · `./testing.md` |
| `D40` | `../checks/gates/preset-required-config.mjs` · `./contracts/presets.md` | `D77` | `./policy.md` · `./guides/bootstrap.md` |
| `D41` | `./contracts/presets.md` · `../notes/implemented/architecture/2026-11-09-generic-specific-separation.md` | — | — |

### 2.5 五处机械加固（严守 `73/74` 封顶）与 `pnpm notes:for` 算法升级

1. **统一审计原语（`tools/lib/session/notes-audit.mjs`）+ `notes-supersession.mjs` 对称覆盖 `rejected/`**：
   - 在 `notes-audit.mjs` 单源新增 `rejectedOrphansDocs`（凡 `lifecycle === 'rejected'` 的活跃 Note，在 `docs/**/*.md` 中相对入链数为 0 即判孤儿——仅自身出链、仅另一篇 Note、仅 `_backlog/` 均不算）；
   - `checks/gates/notes-supersession.mjs` 与 `probes/analyze/notes-audit-probe.mjs`（含 `--strict`）**同源消费**该判定（零影子逻辑）；当盘上存在首批 5 篇 `rejected/` 后，真树通过语印出 `implemented ×122 + rejected ×5`（若盘上为 0 篇则不假红、如实印 `rejected ×0`）；
   - 复活删除某篇 `rejected/` 时，`md-links.mjs` 自动咬红合同页残留链接，形成双向闭环（同步清理 `tools/lib/core/markdown-links.mjs:32` 过时注释）。
2. **`ledger-routing.mjs` 重构**：
   - 允许 `## 现行决定` 下出现多个 `### <领域>` 子节（每节恰好一张闭合三列表，禁 `####`、禁 `## 现行决定` 外出现 `###`、禁空域节）；`###` 标题行不计入 `LEDGER_MAX_PROSE_LINES`；
   - 新增硬判据：**「## 现行决定」每行 `决定的家` 必须含 ≥1 条非冻结活载体链接**（不能全部落在 `notes/archived/`）；
   - 保留单格 `≤100` 字、表外散文 `≤10` 行、禁代码块/块级 HTML/frontmatter、每子表内 D 号严格递增、跨全表 `D1..Dmax` 连续唯一、全 `<a id="dN"></a>DN` 锚点、现行表禁 `~~`/`已退役`/`**历史**`、文件与内部 `#dN` 锚点可解析；同步更新 `ledger-routing.test.mjs` 与 `gate-mutation.test.mjs` 第 8 节变异锚点。
3. **`gitignore-shape.mjs` 守卫 `.rgignore`**：
   - 仓根新增 `.rgignore`（内容：`# Frozen Agent Notes are historical snapshots, not current search authority.\n/notes/archived/\n`）；
   - 在 `checks/gates/gitignore-shape.mjs` 同门校验 `.rgignore` 存在且含 `^/notes/archived/$`（补 `gates-negative.test.mjs` 负控）；`tools/lib/core/asset-lanes.mjs` 的 `SURFACE_RULES` 已有 `'.*'` 规则归 `verify`，零未分类风险。
4. **`backlog-liveness.mjs` 补齐归档卡 `去向=rejected` 落点解析**：
   - 自生效日 `opened ≥ 2026-12-04` 起，对 `_backlog/_archive/settled_issues/` 任意归档卡（不限于 `毕业：做`，覆盖 `不做`/`消化`/`以后做`/`做`），只要卡顶声明 `去向=rejected`，该行必须包含指向 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` 的真实存在 Markdown 链接（无链/inline code/自链/错目录均判红）；历史归档卡零回填；补 `tests/tools/backlog-liveness.spec.ts` 四态单测。
5. **`probes/analyze/notes-audit-probe.mjs`（`pnpm notes:for` / `pnpm notes:audit`）升级 + 找法一致性回归测试**：
   - 读盘纳入 `notes/rejected/` 与 `notes/proposed/`；`pnpm notes:audit` 新增打印 `rejected ×N` 与 `零 docs 入链 rejected`；
   - `pnpm notes:for <path>` 四项升级：① **默认只查活跃树**（`implemented/` + `rejected/` + `proposed/`），仅显式传 `--archived` 才附带冻结历史；② **合同出链反查**：当 `<path>` 为盘上 `.md` 文件时，额外追随其出链中指向活跃 `notes/` 的目标（保证查合同页必出其挂靠的全部 `rejected/` 与 `implemented/`）；③ **按相关性分层排序**：Tier 1 `Owns` 精确/前缀命中置顶 → Tier 2 `rejected/` 护栏 → Tier 3 活跃正文/合同引用 →（仅 `--archived`）Tier 4 冻结归档；④ 同步更新 [docs/reference/commands.md](../../../../docs/reference/commands.md) 的 `pnpm notes:for`/`pnpm notes:audit` 说明并补全 [tests/checks/notes-audit-cli.test.mjs](../../../../tests/checks/notes-audit-cli.test.mjs)；
   - 在 `tests/checks/` 落地全仓 ADR 找法一致性回归测试（断言 `.rgignore`、`AGENTS.md`、`docs/README.md`、`docs/decisions.md`、`_backlog/AGENTS.md`、`notes/AGENTS.md` 均含 ADR / `notes/rejected/` / `notes:for` 指针）。

### 2.6 全仓触达面、`doc-budget` 余量与门禁防雷表（Slice 3 零踩坑清单）

实施 Slice 3 改文档时，必须同时遵守三道本仓专属防雷红线：
- **`doc-budget` 5% headroom + >20% 反向棘轮**：对 3 份紧约束文件（`policy.md` 余 42 B、`host-and-lib.md` 余 33 B、`release.md` 余 110 B、`dev-loop.md` 余 148 B）**先压冗余废词再挂短指针，不盲提上限**；
- **`nav-count-claims` 禁写库存篇数**：在 `AGENTS.md` 与 `docs/**` 中**绝不写**「`notes/rejected/（5 篇）`」「`notes/ 370 篇`」这类阿拉伯数字篇数，一律写「`notes/rejected/` 目录树」「清单 = 目录本身」；
- **`md-links` 禁 `.md#L<num>` 锚点 + `doc-taxonomy` 禁 `docs/` 链 `_backlog/`**：相对 Markdown 链接只链文件路径或真实 Markdown 标题锚点，且 `docs/` 全树零 `_backlog/` 链接。

| # | 触达面 | 实测 / 可用上限（余量） | 必做变更 |
|---|---|---|---|
| 1 | 根 [AGENTS.md](../../../../AGENTS.md) | 6,618 / 7,680 B（余 1,062 B） | 写入 ADR 三步找法（含 `pnpm notes:for <path>` 与 `.rgignore` 屏蔽 `notes/archived/`）；命令表补 `pnpm notes:for <path>` |
| 2 | [docs/README.md](../../../../docs/README.md) | 6,503 / 7,052 B（余 549 B） | 30 秒表「查决策理由」行补合同挂链 + `notes/rejected/` + `pnpm notes:for`；**修正第 53 行过时描述** |
| 3 | [docs/AGENTS.md](../../../../docs/AGENTS.md) | 5,694 / 6,080 B（余 386 B） | 明示合同页允许且要求用极短指针挂靠本域核心 `implemented/` 与全部活跃 `rejected/`（禁复述推理正文）；挂靠 `parallel-adr-dir` 否决件；明示新 D 号严准入与 6 域分节 |
| 4 | 13 份 `docs/contracts/*.md` + `docs/{architecture,policy,testing}.md` | 见诊断表（紧约束 3 份先压冗余） | 修正 `policy.md:17`；挂回 5 篇首批 `rejected/` + 34 篇核心 `implemented` Note（含 5 篇唯靠 `issues/README` 吊命 Note）；核验 11 条仅链 `archived/` 核心 D 号边界在活合同表达清晰；`repo-hygiene.md` 补 `.rgignore` 约定 |
| 5 | `docs/guides/{dev-loop,repo-handoff,release-runbook}.md` + `docs/reference/commands.md` | `dev-loop` 余 148 B、`repo-handoff` 余 321 B、`release-runbook` 余 250 B | `dev-loop.md` §2.1 接入 ADR 找法与 `notes:for`；`repo-handoff.md` §4 补 ADR 入口；修正 `release-runbook.md:9`（`§五` → `§九`）；`commands.md` 更新 `notes:for`/`notes:audit` 说明 |
| 6 | 仓根 `.rgignore` + `notes/{AGENTS,README}.md` + `notes/rejected/AGENTS.md` | `notes/AGENTS.md` 余 155 B、`notes/README.md` 余 1,080 B | `.rgignore` 落地；`notes/AGENTS.md` §取代检查展开至 `rejected/` 复活核销与 `decisions.md`；`notes/rejected/AGENTS.md` 明示活 `docs/` 入链与复活核销规则 + 三类不入库边界；`notes/README.md` 同步门禁表、挂 `notes-tree-and-carrier-gates` 与 `notes:for` 新行为 |
| 7 | `_backlog/{AGENTS,issues/README}.md` + `_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md` | 不受 `doc-budget` 管 | 统一写入 ADR 找法；`issues/README.md` 骨架 `## 已知与未决` 增软提示「历史 ADR 与否决边界核对」；`requirements-*` 显式指向合同页/`decisions.md`/`notes/rejected/`/`notes:for`；`issue-to-note.md` 落地三问 × 四出口负知识吐出闭环 + `<class>/` 路径修正 + 合同挂链步骤 |
| 8 | `.agents/skills/{agent-note-definition,notes-consistency-audit,close-out-definition}/SKILL.md` | 不受 `doc-budget` 管 | `agent-note-definition` 补 `rejected/` 复活核销与合同挂链；`notes-consistency-audit` 对齐上游强硬留活红线（仍被活跃 D 号/合同/负知识引用者不论年龄留活跃）；`close-out-definition` §6 补「是否打破合同页挂出的 `rejected/` 或触发重启条件」 |

### 2.7 `_backlog/methods/issue-to-note.md`：三问准入 × 四出口负知识吐出闭环（Slice 4 落地）

保留本仓既有「三问准入（反事实 / 单一 owner / 重开）+ bug 默认不产 Note + 五路分流」，在关停前补齐「负知识吐出检视」：

| 毕业结论 | 推敲中若否决了“不记住就会重犯的诱人错路” | 吐出落点与同步动作 |
|---|---|---|
| **`不做`** | 满足 `notes/rejected/AGENTS.md` 进门两条（明确否决 + 仍是可信且有诱惑力的错误） | **必吐** `notes/rejected/<class>/YYYY-MM-DD-<topic>.md`（含原提案 / 否决理由与证据 / 备选 / 重启条件），`去向` 记 `rejected` 并写 Markdown 链接，**同变更挂入所属活 `docs/` 合同页**（`notes-supersession` + `backlog-liveness` 双门兜底），不走 `none` 沉死归档卡 |
| **`消化` / `以后做`** | 经实证/考古排除了诱人错路（如维持现状而非自造机制） | **不默认吞进 `none`**：① 已有同决定活跃 owner Note → 回写进该 owner Note 的 `## 备选方案`；② 属独立诱人路线且无现成 owner → 吐出独立 `notes/rejected/<class>/YYYY-MM-DD-<topic>.md` 并挂入所属活 `docs/` 合同页，`去向` 记 `rejected` |
| **`做`（`implemented`/`proposed`）** | ① 常规同题备选<br>② 伴生另一条**独立成题、极易单独重提**的重大否决路线 | ① 常规备选写主线 `implemented` Note 的 `## 备选方案`（继续受三问约束）；<br>② 独立成题的重大否决允许**拆分吐出伴生 `notes/rejected/<class>/...`** 并挂入所属活 `docs/` 合同页（已落地的移除/禁用仍归 `implemented/`，不进 `rejected/`） |

---

## 3. 四切片垂直推进计划（每片独立先红后绿、独立全绿可提交）

1. **Slice 1（地基：`.rgignore` + 首批 5 篇历史 `rejected/` 示范件 + `notes-supersession` 对称门禁 + `notes:for` 升级）**：
   - 新增 `.rgignore`（屏蔽 `/notes/archived/`）并在 `gitignore-shape.mjs` 加守卫 + `gates-negative.test.mjs` 负控；
   - 在 `notes-audit.mjs` + `notes-supersession.mjs` 对称实现 `rejected/` 强制活 `docs/` 入链（五态单测 + 变异锚点），清理 `markdown-links.mjs:32` 过时注释；
   - 落地 **5 篇历史真实 `notes/rejected/` 示范护栏**（未挂合同前真树 `pnpm verify` 咬红 5 篇 → 挂回 `multi-human.md` / `data-model.md` / `cultivation.md` / `delegation.md` / `presets.md` / `docs/AGENTS.md` / `docs/decisions.md` 后转绿）；
   - 升级 `probes/analyze/notes-audit-probe.mjs`（读 `rejected/`/`proposed/`、`notes:for` 默认仅活跃 + 合同出链反查 + `Owns` 置顶排序 + `--archived` 开关、`notes:audit` 报 `rejected` 孤儿）并扩 `tests/checks/notes-audit-cli.test.mjs`。
2. **Slice 2（`docs/decisions.md` 6 域宪法化 + 25 条纯归档 D 号清偿 + `ledger-routing` 升级）**：
   - 重构 `checks/gates/ledger-routing.mjs`（支持 `## 现行决定` 下 `### <领域>` 多表汇总 + 强制每行现行 D 号 ≥1 条非冻结活载体链接）并更新 `ledger-routing.test.mjs` 与 `gate-mutation.test.mjs` 第 8 节（未修 25 条前真树先红 → 补齐后转绿）；
   - 原位将 `docs/decisions.md` 按 6 域重排、页首写清 ADR 三步找法与新 D 号严准入、为 25 条纯归档 D 号补附 `doc-taxonomy` 合规活载体链接；在 `_backlog/triggers.md` 登记 `>32 KB`（~100 条宪法 D 号）拆分触发。
3. **Slice 3（全仓入口统一找法 + 4 处活面纠偏 + 34 篇核心 Note 挂回活合同 + 防回归守卫）**：
   - 修正 `docs/README.md:53`、`docs/policy.md:17`、`docs/guides/release-runbook.md:9` 漂移；
   - 按附录全表将 34 篇核心活跃 Note（含 29 篇 `architecture`/`feature` + 3 篇负向护栏 + 2 篇唯靠 `issues/README` 吊命 Note）挂回所属活合同/文档（严守 `doc-budget` 5% headroom 与 `nav-count-claims`），并逐条核验 11 条核心归档 D 号边界在活合同表达清晰；
   - 同步更新根 `AGENTS.md`、`docs/README.md`、`docs/AGENTS.md`、`docs/guides/{dev-loop,repo-handoff}.md`、`docs/contracts/repo-hygiene.md`、`docs/reference/commands.md`、`_backlog/AGENTS.md`、`notes/{AGENTS,README,rejected/AGENTS}.md`；
   - 在 `tests/checks/` 落地全仓 ADR 找法与 `.rgignore` 防回归测试（先红后绿）。
4. **Slice 4（`_backlog/` 负知识吐出闭环 + `backlog-liveness` `rejected` 校验 + 3 份技能校准 + 盲审毕业）**：
   - 扩展 `checks/lib/backlog-liveness.mjs`（前向校验 `opened ≥ 2026-12-04` 归档卡 `去向=rejected` 真实落点解析）并补 `tests/tools/backlog-liveness.spec.ts` 四态单测；
   - 更新 `_backlog/issues/README.md`、`_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md`；
   - 校准 `.agents/skills/{agent-note-definition,notes-consistency-audit,close-out-definition}/SKILL.md`；
   - 执行全仓冷启动 ≤2 跳找法验收 + P5 无历史上下文只读独立子代理盲审（0 blocker）→ 交付实现 Note（互链 D36 / D79 / 三边 Note），同变更归档问题卡与本调研目录。
