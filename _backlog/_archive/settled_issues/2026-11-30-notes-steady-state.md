---
status: 已结
opened: 2026-11-30
---

# notes 体检后的三个口径裁决——三边切片、锚点 slug、`## 验证` 的身份

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 毕业：做 ｜ 类型：Task ｜ 可关闭：是 ｜ 结案：2026-11-30
>
> **结论/去向**：implementation — 门禁 + 合同即载体：`checks/gates/notes-format.mjs`（三边全量 + 收据规则 ⑧）、`tools/lib/core/agent-note-edges.mjs`、`tools/lib/session/notes-audit.mjs`、`notes/README.md` §五；理由已随 §八 迁入[对齐 Note](../../../notes/implemented/process/2026-11-30-dsh-agent-note-alignment.md) `## 后果`，不再另立 Note
>
> 审查：agent（三轮独立只读盲审：一轮 FAIL 2 blocker → 二轮 FAIL 1 blocker（修出来的新错）→ 三轮 PASS）；用户裁决三问 2026-11-30

**问题与期望结果：** 兄弟仓 `ai_dsh_assitant` 的「notes 信噪比整改」卡提供了一套方法：标准一致性审计 →
逐段核对 → 机械代理指标 → 首次体检 → 「干净也是结果」。本仓今天刚结项四张 notes 治理卡（108/108 三边、
旧载体表清零、248 篇归档），用同一套方法做了一次只读体检
（[底稿](../../research/notes-governance/2026-11-30-notes-first-physical.md)）。

体检结论：**语料是干净的**。285 个符号引用里真腐化 2 个、0 篇需要重切、三边全量生效只红 1 篇。
兄弟仓的「存量需重切」假设在他们自己的数据下被证伪，本仓同型假设也被证伪。

剩下的不是语料问题，是**三个规则自己没说清的口径**。期望结果：三个口径各有一个用户裁决，
裁决后各自落到该落的家（门禁条件 / 判据 / 格式合同），不新建机制、不加门禁、不批量动语料。

**当前情况（事实）：**

| 观测 | 数字 | 出处 |
|---|---:|---|
| implemented / archived | 108 / 248 | `pnpm notes:audit` |
| 三边回填 | 108/108 · 108/108 · 108/108 | 同上 |
| `Pin` 分布：门禁 id / 文件路径 / `无 — …` | 19 / 58 / **31** | 本卡 §「Pin 占位词」 |
| 其中 `无 — 存量未钉住`（占位词，非真代价） | **31/31** | 同上 |
| 死路径 / 取代缺回链 / 状态行不符 | 0 / 0 / 0 | 同上 |
| 符号引用（去重）/ 真腐化 | 285 / **2** | 底稿 §4 |
| 三边全量生效红面 | **1 篇**（锚点用 slug 写法） | 底稿 §3 |
| `## 验证` 字节占比 / 含收据标记 | 20.9% / 101/101 | 底稿 §5.3 |
| `pnpm notes:drift` | 0（回填当天基线，非「无漂移」） | 底稿 §2 |

**裁决（用户 2026-11-30）：** ① 退切片；② 判据认 slug；③ 指针节。

**裁决后的复核（agent，同日）——「108/108 回填完成」这个前提不实：**

用户要求「长期做对、不要短视」后，我回去看了 31 篇 `Pin: 无 — 存量未钉住`。结论：那不是「代价」，是占位词。
其中 4 篇的 `Owns` **就是一道门禁**（`fix-evidence.mjs` / `method-contract.mjs` / `surface-coverage.mjs` /
`nav-count-claims.mjs`），写「未钉住」是门禁自己不认自己；另 14 篇的 `Owns` 文件被 1–22 支 spec 直接 import。

如果先退切片再回填，门禁会把这 31 篇的空话封成「合规」，以后没有任何东西会提醒——因为门禁绿了。
这正是本仓今天要治的病（容器齐了、执行者没到）在三边上的翻版。所以顺序必须是：

| 步 | 做什么 | 为什么在前 |
|---|---|---|
| **0** | 31 篇 Pin 逐篇过：有门禁指门禁 id、有 spec 指 spec、真钉不住的写**真代价**（为什么这条决定没有可观察的失败） | 回填真正完成；否则退切片封进去的是半成品 |
| **1** | 收紧 `无 — 代价` 判据：代价串禁含「存量 / 未钉 / 待回填 / TODO」占位词 | 把占位词挡在门外，防止下一个人继续用空话过门 |
| **2** | 退切片 + 认 slug（裁决 ① ②） | 这时退，封进去的是真的 |
| **3** | `## 验证` 指针节（裁决 ③）：先定收据特征的机械边界（commit SHA / `N/M passed` / `×N` 计数），新写生效，存量触碰即收窄 | 这条边界同时是 `notes:audit` 的收据候选判据，一处定义两处用 |

**下一步：** 按上表顺序执行；步 0 由 agent 逐篇判定（证据 = 门禁文件存在 / spec 直接 import Owns 文件），
判定表贴进本卡 `## 执行记录`，可复核。

## 范围与排除项

- **在范围内**：三个口径裁决及其落点；2 处事实更正；体检底稿留在 research。
- **不在范围内**：
  - 再切一轮语料（数据不支持）；
  - 给 53 / 59 篇补 `## 问题` / `## 后果`（迁移规矩禁止写空壳）；
  - 符号门禁（6 篇「删除记录」会假阳）、常驻符号视图（分类规则无法做到可信，见底稿 §4）；
  - 新增门禁（73/74 封顶）、动 `notes/archived/`、动 `vendor/dsh/`；
  - 批量收窄 101 篇 `## 验证`（169 KB 内容手术，除非用户点名）。

## 已知与未决

已知：底稿全部数字与命令；四张已结卡
（[三边机制](2026-11-30-notes-owner-anchored-edges.md)、
[存量处置](2026-11-30-notes-corpus-disposition.md)、
[issue→note 边界](2026-11-30-backlog-note-handoff-boundary.md)、
[提示词面契约](2026-11-30-prompt-surface-note-contract.md)）。

未决：上面三问。

**本轮反省（2026-11-30，留作方法教训）：** 本卡第一版把三片直接写成「推荐方案」并请用户四选一，
用户选后 5 分钟内动了 14 个文件。错在：① 用 `ask_user_question` 替代了「推敲」——方案没比较、
AC-9 式样本回读没做；② 借了兄弟仓的方法也偷借了结论——他们有「容器没执行者」的病，本仓没有，
硬套就是在为产出而制造动作；③ 三片里有两片是「加制度」而不是「补执行者」。用户叫停、全部退回、
重写本卡。后续执行者：**先把三问裁决拿到，再动任何文件**。

## 方案与取舍

三问各有两个选项，倾向已在「未决问题」写出。此处只记一条横向取舍：

| 路线 | 代价 | 判定 |
|---|---|---|
| **裁决三问、各落其家**（本卡） | 一次门禁变更 + 两处文档 | 是 |
| 立「符号视图 + 收据限形」为机制 | 新产物 + 新规则，执行者仍无人 | 否——本仓今天的病是口径不清，不是机制不够 |
| 不动，留到下次体检 | 三问继续悬着，下次体检再查一遍同样的 2/285 | 否——退切片是一行的事，拖着的成本更高 |

## 事实与读者

- **事实（新增/修改）**：`agent-note-edges.mjs` 的 `noteEdgeProblems` 日期条件与 `anchorMatches`；
  `notes-format.mjs` 的 `ownsOwners` 收集范围与 ×0 分支；`backlog-liveness.mjs` 对 `archived/` 的处理；
  `notes/README.md` §五两处（三边段、`## 验证` bullet）。
- **唯一入口**：门禁 = `checks/gates/notes-format.mjs`；三边判据 = `tools/lib/core/agent-note-edges.mjs`；
  格式合同 = `notes/README.md` §五。本卡不复制判据。
- **读载体 / 写载体**：读者 = 维护 agent；写载体 = 门禁 + 合同。
- **环境坏法**：不适用（治理面，无运行时）。

## 执行记录

### 步 0 — 31 篇 `Pin: 无 — 存量未钉住` 逐篇判定（2026-11-30）

判据（三档，按优先级）：**G** = `Owns` 就是一道门禁，或决定正文点名的门禁 id 存在 → Pin 写门禁 id；
**S** = 有 spec 直接 import / 读 `Owns` 文件，且 spec 名与决定主题对得上 → Pin 写该 spec；
**C** = 真钉不住 → 代价必须回答「这条决定为什么没有可观察的失败」，不许再写「存量 / 未钉」。
证据 = `ls checks/gates/` + `grep -rl` over `tests/**/*.spec.ts`（原话见体检底稿 §4 命令）。

| # | Note | 档 | 新 Pin | 一句话理由 |
|---|---|---|---|---|
| 1 | fix-evidence-gate | G | `fix-evidence` | 决定第 1 句就是「门禁 = checks/gates/fix-evidence.mjs」 |
| 2 | method-contract-type-facts | G | `method-contract` | Owns 即该门禁 |
| 3 | guard-surfaces-not-samples | G | `surface-coverage` | Owns 即该门禁 |
| 4 | nav-count-doc-class | G | `nav-count-claims` | 决定第 1 条「扩既有门」就是它 |
| 5 | product-type-single-source | G | `product-type-sources` | 决定第 1 条「新增门禁 product-type-sources」 |
| 6 | blocking-tool-cancellation | S | `tests/lib/shared/abortable.spec.ts` | 唯一直接测 `abortable.ts` 的 spec |
| 7 | command-slug-boundary | S | `tests/host/commands/prd-command.spec.ts` | 唯一 import `deliverable-path.ts` 的 spec（slug 遍历在其中） |
| 8 | seat-matrix-team-collaboration | S | `tests/host/delegation/seat.spec.ts` | 直接测 `seat.ts`；`team-seat-guard.spec.ts` 是它的消费者 |
| 9 | company-file-read-state | S | `tests/host/contract/file-shape-agreement.spec.ts` | 三个 contract spec 都读 `company-root.ts`，这是第一个 |
| 10 | fuzz-bounded-differential-guards | S | `tests/lib/shared/parsers-fuzz.property.spec.ts` | 直接 fuzz `bounded.ts` |
| 11 | client-error-ring-benign-notices | S | `tests/client/wiring/error-ring.spec.ts` | 直接测 `error-ring.ts` 的 null 处理 |
| 12 | e2e-round6-one-boundary-object | S | `tests/client/wiring/attention.spec.ts` | 边界对象住 `attention.ts`；`attention-tab.spec.ts` 是渲染面 |
| 13 | delivery-check-v2 | S | `tests/host/commands/delivery-command.spec.ts` | 直接测 `/delivery check` |
| 14 | cross-session-pending-approvals | S | `tests/client/presence/attention-history.spec.ts` | 跨会话读历史 = `attention-history.ts` |
| 15 | diagnosable-failure-and-scope | S | `tests/client/cultivation/cultivation-data.spec.ts` | 结果型读失败的唯一 owner spec |
| 16 | fresh-checkout-pointer-and-init-stderr | **C**（盲审改判） | `无 — stderr 回放只在 init 真失败时才可观察…` | 初判 S 钉 `setup-invocation.spec` 是**假 Pin**：它只守 `pnpm setup --` 调用形，与决定的 stderr 回放无关；`dev-entry-guards` 守的是 spawn 失败（BUG-283）不是 init 失败 |
| 17 | ci-fresh-tree-vendor-install-and-heap | **C**（盲审改判） | `无 — 守的是 workflows/*.yml 的 install 步，只有 CI 冷树本身能观察…` | 初判 S 同上，是假 Pin；没有 spec 读 `ci.yml:49` 那一行 |
| 18 | native-runtime-observability-and-diagnostics | S | `tests/host/logging/host-observability.spec.ts` | 直接测 `host-observability.ts` |
| 19 | followup-bug-sweep | S | `tests/host/fs/safe-file.spec.ts` | 直接测 `safe-file.ts` |
| 20 | eight-bug-second-sources | S | `tests/tools/markdown-lines-parity.spec.ts` | 单一事实源的 parity 守卫 |
| 21 | converge-evidence-home | S | `tests/tools/converge-rules.spec.ts` | 直接测 `converge.mjs` 的规则 |
| 22 | notes-consistency-governance | S | `tests/checks/notes-audit-cli.test.mjs` | 机械面的唯一自测 |
| 23 | prepush-decouple-live-lanes-and-single-vitest | S | `tests/tools/lane-match.spec.ts` | 直接测 `asset-lanes.mjs` 的 lane 分派 |
| 24 | client-static-guards-and-contract-sweep | S（二轮盲审改判） | Owns `#buildApprovalCopy`；Pin `tests/client/tabs/attention-tab.spec.ts` | 一轮说原锚「零引用」是 grep 误判，我按它建议改 `#hasBoundary`——那是 round6 篇的决定（:21），本篇决定（:16）新增的是 `AttentionWhatToken`/`buildApprovalCopy`/`buildQuestionCopy`。**锚必须从本篇的决定正文里挑，不是从 spec 里挑。** Pin 改指唯一直接 import 这组 builder 的 spec |
| 25 | dev-product-path-parity | G | `dev-product-parity` | 决定第 1 条「日常通道默认产品同形」= 该门禁 |
| 26 | content-charter | **G → 改钉**（盲审改判） | `charter-entry` | 初判钉错门：决定第 5 条、`## 后果`、`## 验证` 三处点名的都是 `charter-entry`（删 AGENTS.md 宪章链接 → 它红，`content-manifest` 绿） |
| 27 | architecture-rationale | C | `无 — repo 形态是取舍不是行为；`architecture.md` 是它的现在时家，没有可观察的失败` | 真·钉不住 |
| 28 | internal-english-canonical | C | `无 — 英文单份是写作纪律，没有「违规即红」的单一检查点；`delivery-mode-sources` 只守交付模式词表` | 真·钉不住（但值得日后升门禁，见下） |
| 29 | plugin-lifecycle-publish | C | `无 — 「默认安装路径必须绿」是发布时人工冒烟，不是机械检查` | 真·钉不住 |
| 30 | defect-fix-method | C | `无 — 方法文档规定的是工作程序，由卡形状（backlog-liveness）间接守，不直接红` | 真·钉不住 |
| 31 | dsh-five-step-ladder-gap-closure | C | `无 — 对表是导航资产，完整性由 `escape-rate-audit` 统计但不判红` | 真·钉不住 |

统计（两轮盲审修正后）：**G 7 · S 17 · C 7**——31 篇里 **24 篇钉住、7 篇真代价**。初判 G 7 · S 18 · C 6 里 3 篇是假 Pin、1 篇钉松，见各行「盲审改判」。

**步 0 的方法教训**：初判用「门禁文件存在 / spec import 了 Owns 文件」当证据，这和 `无 — 存量未钉住` 是同一种省事——只换了方向。
真判据是**读决定正文，再读 spec 断言**，确认「决定被违反时这条检查会红」。盲审做了这一步，我没有。

**C 档 7 篇的代价串从今天起是合同的一部分**：以后谁想给它们升 Pin，代价串就是反方论证。

**步 0 的副作用发现**：#28 `internal-english-canonical` 的「英文单份」目前**没有任何门禁守**，
而它是提示词面的决定（11 个 persona + 全部 content）。这不是本卡范围，记在 `## 残余缺口`。

### 步 1 — `无 — 代价` 禁占位词

`agent-note-edges.mjs` 新增 `PLACEHOLDER_COST = /存量|未钉|待回填|回填|TODO|待补|暂未|尚未|后续/`：代价串命中即红，
提示语要求「写这条决定为什么没有可观察的失败，或给出真实门禁/spec」。

### 步 2 — 退切片 + 认 slug + `archived/` 豁免

- `noteEdgeProblems`：`date < NOTE_EDGES_ADOPTED` 早退删除；`file` 以 `notes/archived/` 开头早退（冻结层判不了也改不了）。
- `anchorMatches`：新增标题 slug 比对（`headingSlug` = GitHub slugger 口径：小写、去标点、空格→连字符）。
- `notes-format.mjs`：`ownsOwners` 收全部 implemented；`edgeChecked ×0` 改为 fail-closed（防切片被加回来）。
- `backlog-liveness.mjs`：卡级生效日对齐去向封闭集（`opened ≥ 2026-11-03`），目标 Note 不再按日期豁免；删掉死掉的 `targetDate`。

### 步 3 — `## 验证` 指针节

- 收据信号**唯一定义**在 `tools/lib/session/notes-audit.mjs` 的 `verifyReceiptLines`：commit SHA / `N passed|failed|tests|files` /
  `N/M` / `×N` / `ALL PASS`|`N PASS`。按**行**计数，同行多信号只报一次。
- `notes-format` 规则 ⑧：只对文件名日期 ≥ 2026-12-01 的 implemented 判红（存量 96/108 带收据，批量重写违反「不追纯度」）。
- `notes:audit` 复用同一函数出「收据候选」工作表（存量触碰即收窄的待读队列）。

### 顺手（非材料性，commit 承载）

- 2 处事实腐化：`DOC_LINE_BUDGETS` → `DOC_BYTE_BUDGETS`、`questionCopy` → `buildQuestionCopy`。
- `tests/repo/docs/live-declarations.spec.ts` 在 HEAD `c6f7986a` 上已红（断言的旧句子 `测试专属支撑 = \`tests/support/\``
  已被处置轮改成 `**测试专属 → \`tests/support/\`**`）；改为正则同时认新旧写法，保护的事实（家 = `tests/support/`）不变。
- README §八「与借源仓的对齐与偏离」整节迁入对齐 Note `## 后果`（它是理由不是现行规则）；README 留一行指针，
  字节 17.4 KB → 15.5 KB。这同时解掉 `doc-budget`：改前的超限是「理由住在合同里」造成的。

### 落地证据（实跑 2026-11-30）

| 造红 | 红形态（原话） | 还原 |
|---|---|---|
| 删陈旧 Note `2026-11-10-materiality-and-trace-decision` 的 `> Pin:`（旧日期） | `FAIL notes-format: 缺 \`> Pin:\`…` **且** `FAIL backlog-liveness: …2026-11-10-materiality-and-trace-decision.md:10 归档「去向=note」的目标 Note 未满足三边` | `PASS notes-format ×108（三边 ×108）` / `verify: ALL PASS` |
| 把 `architecture-rationale` 的 Pin 改回 `无 — 存量未钉住` | `FAIL notes-format: \`> Pin:\` 的代价是占位词不是理由（「存量未钉住」）…` | ALL PASS |
| 把 `2026-11-14-fix-evidence-gate` 临时改日期为 2026-12-01 | `FAIL notes-format: … \`## 验证\` 第 57 行是收据不是指针（commit SHA：…）` | ALL PASS |
| `pnpm test:checks` | 16 PASS（`notes-format.test.mjs` 29 用例含 4 条新负例） | — |
| `npx vitest run tests/tools/backlog-liveness.spec.ts tests/repo/` | 49 files / 352 tests 全绿 | — |
| `pnpm typecheck` | 绿 | — |
| `pnpm notes:audit` | 三边 108/108 · 死路径 0 · `## 验证` 收据候选 96（存量，不红） | — |

### 盲审记录（2026-11-30，独立只读子代理，无历史上下文）

**第一轮：FAIL**——2 blocker + 5 非 blocker，全部采纳：

| # | 发现 | 处置 |
|---|---|---|
| B1 | 25 篇「真 Pin」里 3 篇假（`content-charter` 钉错门、`fresh-checkout` / `ci-fresh-tree` 的 spec 与决定无关）+ 1 篇钉松（`client-static-guards` 的 Owns 锚零引用）；计数 25/6 应为 26/5 | 四篇改判并落树；步 0 表逐行标「盲审改判」；方法教训写进卡 |
| B2 | `verifyReceiptLines` 用 `>= endLine` 排掉了节内末行——下一标题前无空行 / 文件末行无尾换行 两种写法可绕 | 改 `>`；加回归用例钉两种绕法 |
| n1 | `archived/` 豁免在 `backlog-liveness` 侧只靠 `file` 前缀承重 | 留：三重冗余中前缀是硬编码 lifecycle 时的唯一承重墙，已在 `noteEdgeProblems` 内 |
| n2 | `PLACEHOLDER_COST` 会误杀含「回填/后续/尚未」的真代价 | 留：黑名单是窄的，代价串不该含这些词；今天 5 篇未踩 |
| n3 | SHA 正则把 UUID / CI run 号也标「commit SHA」 | 留：判红对、标签粗；收据就该红 |
| n4 | ⑥ 非材料性确认（HEAD 上 spec 确实红，事实仍成立） | — |
| n5 | ⑤ 搬家：第 3 条「领 D 号门槛」无人守 | 记入残余缺口 |
| n6 | 三处残留旧口径（edges Note :32 / handoff Note :66 / README :203）+ issues/README 状态行过期 | 全部改新 |

修后复跑：`pnpm verify` ALL PASS · `notes-format.test.mjs` 30/30 · B2 两种绕法各 1 hit。

### 第二轮盲审（2026-11-30，另一独立只读子代理）

**FAIL**——1 blocker，是我按第一轮建议修出来的新错：

| # | 发现 | 处置 |
|---|---|---|
| B1-d′ | `client-static-guards` 的 `#hasBoundary` 是 **round6 那篇的决定**（:21），不是本篇的；本篇决定（:16）新增的是 `AttentionWhatToken` / `buildApprovalCopy` / `buildQuestionCopy`。第一轮说原锚「零引用」是字面 grep 误判，我顺着误判把锚换成了别人的符号 | 改回本篇决定的符号：Owns `#buildApprovalCopy`，Pin → `tests/client/tabs/attention-tab.spec.ts`（唯一直接 import 这组 builder 的 spec；四种边界态 zh/en 都断言） |
| n7 | 步 0 表三个 C 数（7/5/6）不一致 | 统一行改 G 7 · S 17 · C 7 / 24 钉住 / 7 真代价，与表行、实盘一致 |
| n8 | 两篇 `无 — 代价` 说的是「没有 fixture」而非「不可能」——按先例本可写 shape-grep spec | 记入残余缺口：这两篇值得升 Pin，不是终点 |

B2、回归面、旧口径：第二轮全过（`verifyReceiptLines` 边界 `(startLine, endLine]`；七种输入实测；七处文件零残留旧口径）。

**两轮教训（写进方法，不写进规则）**：锚必须从**本篇的 `## 决定` 正文**里挑，再去验证 spec 测它；
反过来（先看 spec 测什么、再挑一个 grep 得到的符号）两轮都产出了假 Pin——第二轮还把别人的决定钉了过来。

### 第三轮盲审（2026-11-30，窄范围：只判 `client-static-guards` 一篇）

**PASS**。三问各给了可复现的「改坏什么 → 哪行红」：把 `attention.ts:152` 的 `whatToken` 丢掉 `reason` → `attention-tab.spec.ts:520/:529` 红；
整串 Owns 与 round6 篇（文件级无锚）不同，不撞重复 owner。这正是前两轮我没做的动作，以后是步 0 的固定项。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm verify` | `notes-format` 打出 `三边 ×108`；无「本期无新写」分支 | 删任一旧 Note 的 `> Pin:` → `FAIL notes-format: 缺 \`> Pin:\``；还原后绿 |
| `pnpm test:checks` | 旧日期 implemented 缺三边**仍红**；`archived/` 冻结件豁免；slug 锚点可解析 | 去掉新负例任一条件 → 对应用例红 |
| `npx vitest run tests/tools/backlog-liveness.spec.ts` | 归档 `去向=note` 指向无三边旧 Note → 红；指向 `archived/` → 不红 | 去掉 `archived/` 豁免 → 夹具红 |
| `pnpm notes:audit` | 三边 108/108，死路径 0 | — |
| `pnpm notes:drift` | 可跑，报数（基线 0） | — |
| 底稿 §3 / §4 数字 | 与 `noteEdgeProblems` 模拟、符号脚本输出一致 | 任一数字对不上 |

## 残余缺口（本卡不收，留给后续）

- **`internal-english-canonical` 没有任何门禁守**「英文单份」（11 个 persona + 全部 content）；它是提示词面的决定，
  值得日后升门禁——但先要定「违规长什么样」（中文进了 persona？content 里混了英文？）。
- `## 问题` / `## 后果` 53 / 59 篇仍在豁免外，靠触碰即升级。
- 4 篇零入链（`prompt-surface-note-contract`、`backlog-note-handoff-boundary`、`notes-owner-anchored-edges`、
  `quality-prevention-contract-pilot`），只能靠 `notes:for` 命中。
- `notes:drift` 还没在真实改动下被检验过。
- 两篇 `无 — 代价`（`fresh-checkout` stderr 回放、`ci-fresh-tree` 的 workflow install 步）说的是「本地没有 fixture」不是「不可能」——按 `setup-invocation.spec` / `dev-entry-guards` 的先例，shape-grep spec 本可写；值得日后升 Pin。
- **「只有跨切面的决定才领 D 号」无人守**（原 README §八第 3 条，随搬家进了对齐 Note）：`docs/decisions.md` 只靠人读。

## 关闭条件

- 用户对三问的裁决已记录在卡顶（答复追加到状态行）；
- 裁决 1 + 2 落树并各有真树红→绿证据；裁决 3 落进 README 与 skill；
- `pnpm verify` / `pnpm test:checks` 全绿；
- 状态行 `审查：` 已记（门禁行为变化须无历史上下文的只读子代理盲审）；
- `去向` 值已选（倾向 `implementation`：门禁 + 合同即载体，不再立 Note；若裁决 3 长出可复用规则
  「证据归 commit、Note 只留指针」的独立决定，再议 `note`）。
