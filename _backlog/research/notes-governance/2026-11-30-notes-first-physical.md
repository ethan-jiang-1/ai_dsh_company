---
topic: notes 首次全量体检（处置轮收口后的机械面、符号面与收据面）
intent: "在 108/108 三边回填完成的当天，对活跃语料做一次只读体检：三边全量生效的真实代价、反引号符号的可解析率与腐化分类、`## 验证` 的收据密度、drift 仪器的基线。是事实底稿，不是决定、不是收据、不带方案。"
---

# notes 首次全量体检 — 处置轮收口后（2026-11-30）

> 位置：`notes/` 存量处置卡（[2026-11-30-notes-corpus-disposition](../../_archive/settled_issues/2026-11-30-notes-corpus-disposition.md)）
> 在同一日收口（108/108 三边、旧载体表清零）之后的第一遍体检。方法借自兄弟仓 `ai_dsh_assitant` 的
> 「notes 信噪比整改」卡（标准一致性审计 → 逐段核对 → 机械代理指标 → 首次体检），**结论不借**。
> 只读：`notes/`、`docs/`、`vendor/` 零改动；脚本一次性，不提交。

## 0. 一句话

机械面干净（死路径 0 / 取代缺回链 0 / 状态行不符 0），语义面比预想干净得多（285 个符号引用里
**真腐化 2 个**，0 篇需要重切）。兄弟仓的假设「存量需要重切」在他们自己的数据下被证伪（0 段被取代）；
本仓同型假设也被证伪，而且余量更大。剩下的不是语料问题，是**三个口径问题**（§5），都要人裁，不要人修。

## 1. 口径与命令

| 项 | 命令 |
|---|---|
| 盘面与机械红 | `pnpm notes:audit` |
| owner 面漂移 | `pnpm notes:drift` |
| 三边全量生效代价 | 对 108 篇逐篇调 `noteEdgeProblems`，`date` 传 `2026-12-01`（= 假设去掉日期切片） |
| 符号可解析率 | `## 决定` 内反引号标识符 → 10.3 MB 树内子串解析（1 460 文件） |
| 收据密度 | `## 验证` 字节占比 + 五类收据标记（SHA / PASS / 比值 / 命令 / 字节数） |

## 2. 盘面

| 观测 | 数字 | 读法 |
|---|---:|---|
| implemented / archived / receipts | 108 / 248 / 35 | 活跃语料约等于一个月产出 |
| 三边 `Owns` / `Pin` / `Supersedes` | 108/108 · 108/108 · 108/108 | 回填完成 |
| 死路径 / 取代缺回链 / 状态行不符 / 收据候选 / 无决定节 | 0 / 0 / 0 / 0 / 0 | 机械面干净 |
| 仅 note→note 入链 / 零任何入链 | 55 / 4 | 无外部读者，只能靠 `notes:for` 命中 |
| 无 `## 问题` / 无 `## 后果` | 53 / 59 | 迁移豁免（按规矩不追补），不是缺陷 |
| 旧 `## 状态事实与载体` 表 | 0 | 回填后清零 |
| 总字节 / `## 决定` / `## 验证` | 807 KB / 247 KB（30.6%）/ 169 KB（20.9%） | 决定与收据近乎同量级 |
| `pnpm notes:drift` | 0（5.1 s） | 回填当天的必然结果，**不能读成「没有漂移」** |

## 3. 三边全量生效的代价：1 篇

假设「闭掉 `FORMAT_ADOPTED` 日期切片会让存量成片红」→ **被证伪**。108 篇里只有 1 篇会红：

`notes/implemented/process/2026-11-10-materiality-and-trace-decision.md` 的
`> Owns: \`docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家\``——锚点是 **slug 写法**
（GitHub 对 `## P1-B 缺陷材料性与修复自授权边界（唯一定义家）` 生成的锚点），而 `anchorMatches`
只认「标题原文相等」或「全文子串」，不认 slug。全仓 6 处同款锚点（`AGENTS.md`、`_backlog/README.md`、
`_backlog/AGENTS.md`、`close-out-definition`、`run-ops`、`dev-loop`）都能点。

这是**判据缺口**还是**写法问题**，需要判：`Owns` 不许含空白，所以带空格的中文标题只能写 slug——
如果承认这类标题可以被 `Owns`，判据就得认 slug；如果不承认，这篇该换 `Owns` 目标。

## 4. 符号级核对

108 篇 implemented 的 `## 决定` 内，反引号包裹的标识符去重 **285** 个；树内子串解析命中 **274**，
未命中 **11**。

| 未解析 | 篇 | 分类 | 判定 |
|---|---|---|---|
| `DOC_LINE_BUDGETS` | process/2026-11-14-decision-ledger-unification | 现名 `DOC_BYTE_BUDGETS`（`checks/gates/doc-budget.mjs:22`） | **真腐化** |
| `questionCopy` | bug-fix/2026-11-23-e2e-round6-one-boundary-object | 现名 `buildQuestionCopy`（`attention.ts:447`） | **真腐化** |
| `REQUIRED_SYMLINKS` | simplification/2026-11-29-retire-claude-compat-symlinks | 本篇就是删除它的那篇 | 合法历史 |
| `WORKER_FAMILY_PRESETS` | feature/2026-11-10-producer-verifier-quality-loop | 原文「由 X 改名并扩为」 | 合法历史 |
| `archiveGitArgs` | process/2026-10-30-converge-evidence-home | 原文「删除 `archiveGitArgs`」 | 合法历史 |
| `resolveActiveView` | simplification/2026-11-02-remove-trajectory-terminal-ui | 已随 trajectory 移除 | 合法历史 |
| `maskHtmlComments` | bug-fix/2026-11-14-shape-state-machine-and-gate-edges | 原文「`maskHtmlComments` 退役」 | 合法历史 |
| `eventsRef` / `namesRef` | testing/2026-11-23-client-static-guards-and-contract-sweep | 原文「清除 `eventsRef`…」 | 合法历史 |
| `fakeS3Ctx` | testing/2026-11-29-test-assets-wave2-client-slot-runtime | 原文「清理手写 `fakeCtx` / `fakeS3Ctx`」 | 合法历史 |
| `ai_dsh_bsimulation` | process/2026-11-14-decision-ledger-unification | 兄弟仓名，不是本仓符号 | 非符号 |
| `startChild` | architecture/2026-11-09-presets-delegation-model | **vendor** 的 `workflow-ptc` 符号 | 探针假阳（haystack 不含 vendor） |

**读法**：真腐化率 2/285 ≈ 0.7%。兄弟仓 12 篇查出 3 个死符号，比例高一个量级；差异的原因不是
我们更勤，而是处置轮已经把「复制事实的旧载体表」清零——被删掉的是事实副本，留下的符号引用是承重引用。

**这 11 个的分类是逐条人读的**。任何「自动分类」（正则识别「删除/改名」上下文）都会把真腐化误归成
「合法记录」——所以符号核对**不能做成门禁**，一次性核对的动作有价值，常驻仪器没有。

## 5. 三个口径问题（本体检的真正产出）

这三个都不是「语料坏了」，是「规则自己没说清」。各要一个裁决，不裁决就不该动手。

### 5.1 三边的日期切片：退还是留

事实：回填完成，切片的唯一存在理由消失；退的代价 = 1 篇锚点（§3）。
裁决：**退**（一行条件 + 真树红证 + 把 `archived/` 豁免写明），还是留到下次触碰。
倾向：退。留着一个「回填前别红」的切片，是在给未来制造「为什么这篇没判」的疑问。

### 5.2 `Owns` 锚点认不认 slug

事实：`Owns` 不许含空白；带空格的标题只能写 slug；全仓 6 处同款链接都能点，唯独 `Owns` 判据不认。
裁决：判据认 slug（与 Markdown 链接口径对齐），还是这篇改 `Owns` 目标。
倾向：判据认 slug。锚点写法本仓已经有两套（ASCII 符号、中文标题），slug 是第三套且是**唯一的
无空白中文写法**；不认它等于宣告「带空格的标题不能被 Own」。

### 5.3 `## 验证` 到底是什么节

事实：101/108 篇带 `## 验证`，101/101 含收据标记（命令 510 / `PASS` 326 / 比值 158 / SHA 103）。
现状是**两句话不在一个层级**：README 说「现在时事实节可以留」，对齐 Note 说「只留指针」。
没人执行的是后者，因为前者才是合同。
裁决：**指针节**（内容判据进格式合同，新写日期生效；存量触碰即收窄）还是**事实节**（承认它是证据居所，
但收据类内容归 `snapshots/receipts/`，Note 里只留「跑过哪条」）。
倾向：指针节。理由不是「短」，是**证据会腐烂而理由不会**——一篇 Note 的 `## 验证` 里写着 `314 tests`，
半年后读者无法判断那是当时的事实还是现在的事实；指针「`pnpm verify` 的 `notes-format` 会红」永远为真。
这是三者里唯一真正需要 owner 拍板的（它改的是写 Note 的人的习惯）。

## 6. 残余缺口（诚实清单）

1. **语义对错仍无机械检查**：符号能解析只证明名字还在，不证明这段话说的还是同一件事。
2. **`## 问题` / `## 后果` 53 / 59 篇仍在豁免外**：按迁移规矩不追补，只能靠触碰即升级。
3. **`Owns` 只查存在与唯一，不查语义**。
4. **4 篇零入链**：`prompt-surface-note-contract`、`backlog-note-handoff-boundary`、
   `notes-owner-anchored-edges`、`quality-prevention-contract-pilot`——只能靠 `notes:for` 命中。
5. **`notes:drift` 还没在真实改动下被检验过**：下次一批代码移动后复测才有读数。

## 7. 干净也是结果

本轮体检：**0 删除、0 归档、0 合并、2 处事实更正**（§4 前两行，非材料性，按「跟事实走」直接改）。
兄弟仓的结论形状相同：处置轮之后，语料的腐化面比直觉小；剩下的工作在口径，不在产量。
