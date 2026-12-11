# Agent Note: notes/ 全量对齐 DSH Agent Note 制度：双轴路径、统一格式与归档封存

Status: implemented

> Owns: `notes/README.md`
> Pin: `notes-format`
> Supersedes: 无

> 部分取代 [2026-11-13 加工环路 Note](2026-11-13-workflow-entry-and-fact-checkpoint.md) 的 notes 侧（`## 状态事实与载体` / `## 未覆盖轴` 必填与 `notes-liveness`），以及 [2026-11-14 树形与载体门 Note](2026-11-14-notes-tree-and-carrier-gates.md) 的平铺树形与旧状态行部分（保留目录 `AGENTS.md` 门牌注入）；加工环路的入口、一致性、事实检查点与验收可执行四条仍现行。

> 上游：[2026-11-30 对齐卡](../../../_backlog/_archive/settled_issues/2026-11-30-notes-dsh-agent-note-alignment.md)（含逐段进度与红证原话）

## 问题

`notes/` 经三个月迭代长成「一轮工作的结案陈词」，不是「一个决定的可取代单元」。2026-11-30 实测：

- 157 篇 implemented 里 **74 篇**的 `## 决定` 是 ≥5 条互不相干项、42 篇标题带 round/wave/批次；
- 全库 **26.0% 的字节**是一个 `## 验证（真跑过）` 流水节（决定 31.8%、输掉方案 17.2%）；
- 136/157 篇状态行带日期（D34 自己明禁），20 篇带「归类：」、25 篇带「取代：」——门禁只查前缀所以全绿；
- 60 天内 `notes/archived/*.md` 被改 **44 次**（多为追移动后的链接），而 `notes-archived-links` 还在逼着继续修；
- 产出密度 393 篇 / 1834 commits ≈ **0.21 篇/commit**，vendor 是 1271 篇 / 22414 commits ≈ 0.057。

后果是可检索性与可取代性一起坏掉：一篇里七个决定只能整篇归档，读者找不到「某个决定的 owner」；
验证流水把会腐烂的事实冻进了 rationale。2026-11-13 的研究曾判「class 子目录不借」，只借分类与证据门槛——
一年后的事实证明那一步只补了执行面，没有改记录单位。

## 决定

**整体内化 vendor 的 Agent Note 制度，并把我们的本地发明收敛到宪章一处**：

1. **双轴路径**：`notes/{lifecycle}/{class}/yyyy-mm-dd-topic-title.md`。lifecycle = proposed / implemented /
   rejected / archived（闭集）；class = feature / bug-fix / simplification / architecture / process / testing（闭集）。
   日期 = 首次提出日，不再进状态行。
2. **统一格式**：前三行逐字 `# Agent Note: <标题>` / 空行 / `Status: <状态>`；状态与目录同轴；
   implemented 骨架 = `## 问题` → `## 决定` → 技术节 → `## 备选方案` → `## 后果`；proposed 另加
   `## 提案` / `## 验收标准` / `## 风险`；implemented 禁提案期标题（提案/计划/迁移计划/验收标准）；
   `## 备选方案` 必载（迁移前确实无法复盘的用精确注释代替）。
3. **证据分家**：Note 只留「哪条检查钉住它 + 红长什么样」；命令输出、SHA、文件清单、覆盖率数字归
   commit/CI 与 `snapshots/receipts/`。收据层整体移出 `notes/`（36 篇 → `snapshots/receipts/`）。
4. **归档封存**：`archived/<class>/` + `archived/manifest.json`（逐件 sha256、append-only），
   归档变更只允许移动 / `Archived: YYYY-MM-DD` / 重记 manifest / 修入链；**出链允许腐烂**，永不回修。
5. **四分处置**：删（只记小 UI 或纯机械改动）/ 合并（批次稿的决定已被别处完整吸收）/ 归档 / 留，
   判据与成对样例住 [notes-consistency-audit](../../../.agents/skills/notes-consistency-audit/SKILL.md)；
   不按字数、年龄或配额。
6. **门禁**：重写 `notes-tree`、新增 `notes-format` 与 `notes-archive-seal`、`notes-supersession` 与
   `proposals` 改递归；退役 `notes-liveness` / `notes-axes` / `notes-archived-links`（74 → 73 门，未撞封顶）。
7. **存量迁移**：355 篇 Note + 2 个 pin 人审 JSON 按分类表 `git mv` 进 class 目录（清单、分类表与脚本冻结在
   [_backlog/_archive/research/notes-consistency](../../../_backlog/_archive/research/notes-consistency/README.md)）；头部与章节名归一；
   有引言且缺 `## 问题` 的补问题；全仓相对链接与字面路径改写；归档首次封存 199 件。

## 备选方案

**只改生产线、不动存量（先 A 后看）**：旧文继续以平铺 + 散文状态行留在 `implemented/`，门禁只对新日期生效。
否决——实测 87 篇没有 `## 问题`、136 篇状态行带日期，双轨会长期并存，读者仍分不清哪套是权威。

**沿用 2026-11-13 结论：只借格式不借 class 双轴**：当时理由是 class 是第二套分类轴、闭集维护成本换不回来。
否决——本轮直接测量的是「单位」错位：一篇多决定导致无法独立取代；class 是让作者在写之前先回答
「这是什么决定」的最廉价手段，且 vendor 1271 篇的维护经验已经验证了它的可扩展性。

**保留收据层在 `notes/` 内**：改动面最小。否决——vendor 没有任何收据目录，证据归 commit/PR/门禁；
把收据留在 `notes/` 等于承认「Note 是混合体」，四分处置里 delete/merge 永远判不干净。

**保留 `## 状态事实与载体` + `## 未覆盖轴` 必填**：这两节确实拦过真逃逸。否决——它们把载体表与覆盖轴
复制进每篇 Note（14.6% 字节），而「事实现行」与「未覆盖缺口」在 DSH 骨架里分别住 `## 决定` 正文与
`## 后果` 的代价段；反销账改由收尾盲审的三问承担（[close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md)）。

**i18n 三件套（`.zh.md` + `.i18n.yaml`）**：不借。本仓读者只有中文维护者，机器 token 保持英文逐字即可；
加语言轴会把 355 篇变 1065 件，收益与成本倒挂。

## 后果

- **得到**：一个决定 = 一篇可独立取代的 Note；路径即分类，全文检索即清单；头部可被机器读、状态行不再
  重复日期与元数据；归档成为事实（sha256 + append-only），活跃区才敢大规模删；宪章收敛到
  [notes/README](../../README.md) 一处，skill 只写次序。
- **付出**：一次性 1057 文件的 diff（355 篇移动 + 636 个文件的入链改写 + 门禁/skill/台账；13 篇 Note 相似度 <50%，
  `git log --follow` 不能自动跨过，历史检索要按内容找）；迁移期双轨文档
  （`docs/`、`_backlog/` 的旧例子）需要跟着改；`notes-liveness` / `notes-axes` / `notes-archived-links`
  的既有负例被新门禁的负例替换。
- **生效日例外**：`## 问题` 开头与 `## 后果` 只对文件名日期 ≥ 2026-12-01 的 Note 强制；更早的存量
  按迁移当日形态保留（能补的已补），补不出的缺口交给四分处置，不写空壳充数。
- **面隔离**：归档走查件抽到 `tools/lib/core/note-archive-store.ts`（只做 fs，保持 tools/lib 的 keyless 纯逻辑）；
  「HEAD 基线」那两个面各自读 12 行 git——operate 不得 import judge（`face-boundaries`），tools/lib 不得 spawn（`layering`）。
- **未做**：原决策台账的 D 号路由表当时暂留为本地偏离（已于 2026-12-04 随 [retire-decision-ledger-one-home](../simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底退役）；
  36 篇 merge 候选与 3 篇 delete 候选属于语义处置，工作表已存
  [_backlog/_archive/research/notes-consistency](../../../_backlog/_archive/research/notes-consistency/2026-11-30-disposition-worklist.md)，按 skill 校准另起一轮。

### 与借源仓的对齐与偏离（2026-11-30 立；自当时的 README §八 迁入）

**全量借**：`{lifecycle}/{class}/` 闭集路径、统一头部与状态语法、三套骨架、`## 备选方案` 必载、禁提案期标题、
归档哈希封存与 append-only、取代检查与合并删除、「先删后档」判据与样例、按目录注入的 `AGENTS.md` 门牌。
来源与研究归档 = [_backlog 研究归档](../../../_backlog/_archive/research/dsh-notes-flow-borrow/README.md)。

**本地偏离**（每条 = 一个输掉的备选「照搬上游」+ 为什么；判据正文住 README，这里只留理由）：

1. **中文单语**：借源仓的 `.zh.md` + sidecar 是为公开文档；本仓读者只有中文维护者（README §六）。
2. **`notes/` 留在仓根**：不搬 `.agents/notes/`；位置不影响制度（2026-11-13 用户两次确认）。
3. **（已于 2026-12-04 退役）原决策台账**：当时作为过渡保留，现已随 [retire-decision-ledger-one-home](../simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底删除，回归上游 one home per fact。
4. **收据层移出 notes**：证据归 commit/PR/门禁；36 篇收据迁 [`snapshots/receipts/`](../../../snapshots/receipts/README.md)，
   `notes/` 里不再有第二种「已结流水」。
5. **`rejected/` 语义**：统一为「被否的提案快照」；结论错误的研究稿归 `_backlog/_archive/research/`。
6. **迁移期一次性归一（不是日常许可）**：2026-11-30 首次迁移在封存前统一改写了头部、章节名与旧状态行；
   封存后正文零改动，日常归档只做 README §三 四件事。
7. **`.json` 伴生件**：升 pin 人审证据与 Note 同目录；manifest 只封哈希，不要求 Markdown 头。
8. **三边（`Owns` / `Pin` / `Supersedes`）与 `## 验证` 指针节**：vendor 没有这些；提示词没有编译器兜底，
   所以把「约束哪个面、哪条检查会红、取代了谁」做成机器可读，把会腐烂的证据挡在 Note 外。判据 = README §五。

## 验证

三条真红在真树上实跑（原话见上游卡 §进度，命令与红形态如下）：

| 检查 | 造红 | 红形态 |
|---|---|---|
| `notes-tree` | 在 `notes/implemented/` 平铺一篇 Note | `structure: … — implemented/ 根只允许 AGENTS.md` |
| `notes-format` | 把一篇新写 Note 的 `Status:` 改成 `proposed` | `第 3 行必须匹配 implemented 的状态语法` |
| `notes-archive-seal` | 给归档件追加一个换行 | `内容与封条不一致（冻结层不许编辑）` |

绿面：`pnpm verify` 全 PASS（`notes-tree` / `notes-format` / `notes-archive-seal` /
`notes-supersession` / `proposal-scheduled`）；`pnpm notes:audit` 可跑（implemented 159 / archived 197 / receipts 35）；`pnpm test:checks` 全数；
`pnpm typecheck` 与 `pnpm lint` 对改动面 0 错误；`pnpm test tests/repo/` 全量通过。判据的回归负例 = `tests/checks/notes-tree.test.ts`、
`notes-format.test.mjs`、`notes-archive-seal.test.mjs` 与 `gate-mutation.test.mjs` 的新分支。

真入口收口：`client-load` / `preset` / `replay` 三条车道 全绿。其中 `foundation-workspace` 与
`company-vp-eng-prd-gate` 两个 authored 回放的 user/message 内嵌了 `agent-note-definition` 的 skill 目录文案，
description 重写后必须同批 `--refresh`（`<sha>`）——否则 replay 判据首差在 @865。这是「模型可见 ⟺ 有金样」的又一次实证。
