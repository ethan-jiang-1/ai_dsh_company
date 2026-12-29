---
topic: 二轮蓝图动手前的 confidence gate 自查：证据分级、理由考古、待补证清单与已内化的长期教训
intent: 回应用户“一定要非常有自信才动手”的挑战，区分一手复核事实、子代理报告与未验证解法假设，撤回抢跑卡片并冻结 goal 直至 gate 全绿
---

# 二轮蓝图动手前的 Confidence Gate 与 Falsifier 自查

> 触发：2026-12-28 用户追问「你觉得很有自信往前推进吗？这个地方必须、一定要非常有自信，才动手」，并提醒「重要的、长期会获益的，一定要内化起来」。

## 0. 结论：当前置信度不够，已停手

- 诊断层（症状、投入倒挂、具体活缺陷）置信度高；
- **落地方案层置信度不足**：R2-W1–W5 的若干拆改动作仍是未经原型与红测试检验的假设；其中至少一条（`SLACK_FLOOR`）经理由考古发现原规则有真实收益，裸删会倒退；
- 已执行的纠正：① 暂停刚创建的 goal；② 删除 5 张抢跑写出的 `待落地` issue 卡（未提交、未进索引）；③ 零生产代码改动；④ 把教训内化进 [CODING_STANDARDS.md](../../../../CODING_STANDARDS.md) 与 [_backlog/methods/requirements-synthesis.md](../../../methods/requirements-synthesis.md)。

## 1. 证据分级

### A 级 · 本次已一手复核（文件/命令见行）

| 事实 | 一手证据 |
|---|---|
| `doc-budget` 的 `SLACK_FLOOR = 0.2` 仍在并参与判红 | [checks/gates/doc-budget.ts](../../../../checks/gates/doc-budget.ts) 第 38、160–167 行；实跑 `pnpm exec tsx -e ...` 复核 52 份文档中 39 份距有效红线 ≤300B、0 份跌破 80% |
| `SLACK_FLOOR` 有真实来历：防止 cap 长期高于内容而诱导把决策索引抄回文档 | 提交 `b59f928c`；[2026-12-12-doc-budget-caps-and-handoff-green.md](../../../../notes/implemented/process/2026-12-12-doc-budget-caps-and-handoff-green.md) 第 15、22 行 |
| GC 后 `FixBites` 丢失：冷记录没有 `priorBugRefs` | [tools/lib/repo/escape-ledger.ts](../../../../tools/lib/repo/escape-ledger.ts) 第 443 行（`isFixBite = priorBugRefs.length>0`）；[tools/lib/repo/backlog-ledger.ts](../../../../tools/lib/repo/backlog-ledger.ts) 第 1244–1275 行（冷记录无 `priorBugRefs`） |
| `notes:for` 按 tier + 文件名字母序排序后 `slice(0,12)`，日期前缀升序 ⇒ 最新 Note 最先被截 | [probes/analyze/notes-audit-probe.ts](../../../../probes/analyze/notes-audit-probe.ts) 第 290、393 行 |
| 需求校验器 ID 正则与校准集 ID 分裂 | [packages/company-pack/src/lib/docs/requirements-check.ts](../../../../packages/company-pack/src/lib/docs/requirements-check.ts) 第 122、125 行（`ID_PATTERN` 只认 MR/REQ/IF/TC 前缀，退役前缀含 STR/SYR/IFR/VR/VP/V）对 [cal-good-01.md](../../../../snapshots/corpora/quality-loop-verifier-calibration/items/cal-good-01.md) 第 3–5 行的 `PRD-2026-Q4` / `StRS-01` / `SyRS-01` / `PRD-REQ-01` |
| `cal-bad-02` 标题自带剧透 | [cal-bad-02.md](../../../../snapshots/corpora/quality-loop-verifier-calibration/items/cal-bad-02.md) 第 1 行 `(Conflicting Budget)` |
| `cfo` / `coo` / `vp-sales` 在默认 `productized` 交付模式下明文 fail-closed | [cfo/agent.cordis.yml](../../../../packages/company-pack/presets/cfo/agent.cordis.yml) 第 40 行、[coo/agent.cordis.yml](../../../../packages/company-pack/presets/coo/agent.cordis.yml) 第 39 行、[vp-sales/agent.cordis.yml](../../../../packages/company-pack/presets/vp-sales/agent.cordis.yml) 第 40 行 |

### B 级 · 子代理深审给出、待我一手复核的数字（口径可能差）

- `tests/ -> src/` 直接 import 253/274（92.3%）；`company-hq.spec.ts` 7,094 行；1,257 槽位守恒（1,204 已修 + 13 已结 + 2 待修 + 38 跳号）；活跃 `notes/implemented/` 71.2% 漂移；60.8% 管元工具；`_dist/安装手册.md` 125 次提交 / 20 次孤立提交；`_backlog/methods/` 66.9 KB。
- 教训：同一句「39/52 距红线 ≤300B」第一次按 cap 直接算只得 19/52，按门禁真正的有效红线（docs 非 reference 的 95% 留白）才是 39/52。**口径必须与判据函数一致，否则数字是错的。**

### C 级 · 未验证的解法假设（不得当已定方案开工）

- `doc-budget` 去掉 `SLACK_FLOOR` 后的替代设计；
- `link-debt` 退役与 `md-links` 等价的证明；
- 「BUG 毕业账本 + 域/公开 Seam 级覆盖率下限」的数据形状与迁移演练；
- `init_motion` / `validate_deliverable` 的契约与收益预测（步数 40→18、token 121k→45k、EN 0/3→3/3 都是目标，不是证据）；
- Verifier Layer 1 的切分与 `requirements-check.ts` 复用方案；
- `notes:for` 排序修复的具体排法。

## 2. 与蓝图冲突的发现（必须先改方案）

1. **`SLACK_FLOOR` 不能裸删。** 原 Note 的理由成立：cap 长期高于内容会诱导把决策索引抄回文档。可考虑的正向设计（尚未验证）：保留单向硬上界与 docs 5% headroom；把「空置」从 `FAIL` 改为 `WARN`/只读审计；或把「随同内容瘦身同 diff 下调 cap」写成审查态准则而不是机械红。选哪条必须先有原型与盲审。
2. **抢跑记录**：曾按蓝图直接写出 5 张 `待落地` 卡并恢复 goal，属未过 gate 即进落地门；已撤回。按 [_backlog/methods/requirements-synthesis.md](../../../methods/requirements-synthesis.md) 新增的 confidence gate，未过 gate 的卡只能停 `推敲中`。

## 3. Confidence Gate（每波动手前必须全绿）

| Gate | 要求 | 判据 |
|---|---|---|
| G1 数字复核 | 承重数字在 HEAD 上亲手复跑，命令与输出入档，口径与判据函数一致 | 无 B 级数字直接进方案 |
| G2 理由考古 | 每个要放宽/删除的既有规则都找到原 Note/commit，写明它买来的收益与替代机制 | 找不到理由不得当“无理由” |
| G3 先证伪 | 写下红测试 / 一次性原型 / 预注册预测并实跑 | 预测被证伪 → 改方案不改观测 |
| G4 公开 Seam | 每项改动有公开 Seam、失败路径 User Story、Schema/硬不变量与 Out of Scope | 写不出就不升 `待落地` |
| G5 独立盲审 | 并行双轴只读盲审 `Standards+Spec` | BLOCKER=0 才改生产代码 |

**G1–G5 全绿之前，不改生产代码、不建 `待落地` 卡。**

## 4. 下一步待验清单（按序）

1. 复核 B 级数字（`tests→src` 直引、`company-hq.spec.ts` 行数、1,257 守恒、Note 漂移口径）。
2. 理由考古：`link-debt`、`bug-coverage`、`guard-red-record`、`coverage-baseline`、`mirror.spec.ts`、`dist-manual` / `dist-freshness`。
3. 一次性原型（住 `runtime/tmp/`，用完即删）：
   - doc-budget 新替代规则在真实 52 份文档上的模拟；
   - BUG 毕业账本 schema 对 7,094L spec 的旧 BUG 迁移演练；
   - `init_motion` / `validate_deliverable` 的输入输出契约与既有纯函数对接；
   - 用 `requirements-check` 真实跑一遍校准稿，看 Schema 分裂的具体报错。
4. 预注册预测与独立双轴盲审；过了才回填蓝图、建 `待落地` 卡、恢复 goal。

## 5. 已内化的长期教训

- [CODING_STANDARDS.md](../../../../CODING_STANDARDS.md) §7：拆旧规则先做理由考古；承重结论分证据级；先写下会证明自己错的观测再动手。
- [_backlog/methods/requirements-synthesis.md](../../../methods/requirements-synthesis.md)：`待落地` 前的 confidence gate（一手复核 / 理由考古 / 一次性原型 / 预注册预测）。
- 本材料本身：研究页把「诊断」与「解法假设」分栏，不再混为一谈。

## 6. G1 一手复核结果（2026-12-28 round 1）

方法：在 HEAD `90688582` 上直接跑只读命令/Node 脚本，不采信转述。逐项对原报告数字做判定：✅ 一致、⚠️ 口径需修正、❌ 不复现。

| # | 原断言 | 复核口径 | 实测 | 判定 |
|---|---|---|---|---|
| 1 | `tests → src` 直接 import 253/274（92.3%） | Node 扫 488 个 spec/test 的静态相对 import 落到 `packages/company-pack/src` 的 `.ts/.tsx`（不含 `.d.ts`） | 253/274 = 92.3% | ✅ |
| 2 | 488 份 spec/test | `find tests` 的 `*.spec.ts(x)` + `*.test.ts` | 456 spec + 32 test = 488 | ✅ |
| 3 | `company-hq.spec.ts` 7,094 行 | `wc -l` | 7,093 | ⚠️ 差 1 行（计数口径） |
| 4 | 1,257 槽位守恒 | ledger.json + L0 卡 + suspended | 1,204 已修（1,146+58）+ 13 已结（11+2）+ 2 待修 + 38 跳号 = 1,257 | ✅ |
| 5 | 30d 80.28 bugs/100 commits | `pnpm audit:escape --window-days 30` | 790 / 985 = 80.20（本轮新 commit 使非 merge 分母 +1；原 984 → 80.28） | ✅ |
| 6 | 71.2% Note 漂移 | `pnpm notes:drift` | 178 篇（有 `Owns` 的 250 篇） | ✅ |
| 7 | 250 篇活跃 Note | `find notes/implemented -name '*.md'` 去掉 AGENTS.md | 251 文件 − 1 AGENTS = 250 | ✅ |
| 8 | 60.8% 管元工具 | 自算 `Owns:` 目标前缀（去 AGENTS.md 后） | 96 prod / 149 其他 / 4 unknown / 1 none | ⚠️ 与原 98/152 有 ±2 分类口径差 |
| 9 | `_dist/安装手册.md` 125 次 / 20 次 solo | `git log` + `git show --name-only` 行数去空白比对 | 125 / 20 | ✅ |
| 10 | `_backlog/methods/` 66.9 KB | `wc -c` | 68,056 B（本轮内化 +1,115 B 后） | ⚠️ 基线时 66,941 B 可信 |
| 11 | 39/52 距红线 ≤300B | tsx 读 `DOC_BYTE_BUDGETS` 与有效 floor（docs 非 reference cap×0.95） | 39/52；0 份低于 80% | ✅ |
| 12 | 6/9 `cal-bad-*` 4–7 行 202–309B | `wc -l/-c` | 6/9 | ✅ |
| 13 | `cal-bad-02/03` 标题剧透 | head | 确认 `(Conflicting Budget)` / `(Commercial Overreach)` | ✅ |
| 14 | 3/10 write cases target-level 内容断言；CEO 旗舰 0/6 | Node 统计 `workspaceSpec.targets` 的 `mustMatch`/`forbidMatch` | 3 个；CEO 10 题仅 1 个（`ceo-cross-func-conflict-preserve`）；4 个核心旗舰（two-piece×2、no-ghostwriting×2）零内容断言 | ⚠️「6 道旗舰」无定义，改用可复现表述 |
| 15 | SlotTestRuntime 14/97 | `rg -l` | tests/client 内 12/97；repo-wide 14 文件（含 support、failure-classes.md） | ⚠️ 原报告是 repo-wide |
| 16 | fast-check 0 | `rg -l` | 0 | ✅ |
| 17 | Markdown 语料 8.74 MB / 1,001 份 | `git ls-files -z '*.md'` | 1,222 文件 / 9,041,893 B = 8.62 MiB | ❌ 不复现 |
| 18 | 治理 TS 81,399 LOC | `find checks tools probes` 的 ts/tsx/mjs/js | 82,014 | ⚠️ 差 615（口径未对齐） |
| 19 | 测试 LOC 148,625 | `wc -l` 456 spec | 135,401 spec + 12,736 test = 148,137 | ⚠️ 口径差 |
| 20 | src 70,939 LOC / 274 modules | `wc` / Node | 70,939 / 274 | ✅ |

**G1 结论**：核心承重数字（1,257 守恒、92.3% 直引、71.2% 漂移、30d 逃逸率、39/52 有效红线、校准坏稿 6/9、`_dist` 125/20）已一手复现；5 项需改口径，1 项（Markdown 语料 8.74 MB / 1,001）不复现、不得再作为承重数字引用。

**进度**：G1 见 §6；G2 见 §7；G3 见 §8；G4 见 [R2-W1 修订设计合同 rev2](2026-12-28-r2-w1-revised-design-contract.md)；G5 见 §9（首轮 BLOCKER=4/5，rev2 修复后待复审）。

## 7. G2 理由考古（2026-12-28 round 1）

对每个拟放宽/删除的规则，读原实现头注 + `git log -S`，写明它买来的收益与「裸删会丢什么」。结论：**6 项中 5 项都不能裸删**；`mirror.spec.ts` 其实不是深 Seam 的硬障碍。

| 规则 | 原收益（一手出处） | 裸删/放宽的后果 | 需要的承接设计（尚未定稿） |
|---|---|---|---|
| `doc-budget` `SLACK_FLOOR = 0.2` | 2026-12-12 Note：cap 长期高于内容会诱导把决策索引抄回文档，要求 cap 随内容下调 | 文档瘦身到 80% 以下会被判红；裸删则 cap 可长期悬空 | 单向硬上界 + docs 5% headroom 保留；空置改 `WARN`/只读审计；或「同 diff 下调 cap」进审查准则。需原型 |
| `doc-budget` `HEADROOM_FLOOR = 0.05` | commit `abb02d1e`（2026-11-10）：DSH 目标内留 ≥5% headroom（docs 非 reference 适用）；「顶格=饱和信号，处置是搬/压，不是提额」 | 删掉 → 文档顶到 100% cap 仍绿，饱和信号消失 | **保留 FAIL**（rev2/3）；39 份紧绷文档的「放宽留白」拆 W1-A2（需 cap 提额论证） |
| `link-debt` gate | 2026-11-03 立：`md-links` 对 `snapshots/`、`runtime/`、`company-workspace/` 证据路径与冻结层直接跳过（见 `tools/lib/core/markdown-links.ts` 第 229–231、322–323 行），44 条死链曾看不见；本门把 moved/live 计数棘轮化 | `md-links` 不覆盖证据路径 → 新死链漏检 | **不能当重复门禁退役**；若为降门禁数，须把 moved 规则并入 `md-links` 并证等价 |
| `tests/repo/budget/bug-coverage.spec.ts` + baseline | 2026-11-14：181 张已修卡哪些没有具名守卫；「具名守卫只升不降 + 新修 BUG 必须带 `BUG-nnn` 标题」 | 无具名锚点后深 Seam 承接无从自动核对 | 显式「毕业账本」：新修 BUG 须有 `BUG-nnn` 标题 **或** 指向真实深 Seam/属性测试的可机械解析 graduation 记录 |
| `guard-red-record` gate | 2026-10-09 立：标题声称守卫 `BUG-nnn` 就必须带 `// 负例留证` 红配方（曾抓到 36 个 spec 无一处负例） | 没红配方的「守卫」可能永不能红 | 与上条同一毕业账本：graduation 记录须含可复跑红配方或指向已有红测试；不能只删门禁 |
| `checks/lib/coverage-baseline.json`（逐文件 395 键地板） | 2026-11-13：当时 188 插桩文件 3 个 0%、30 个 <80%；从实测起步只许变好；防 `git mv + --drop` 重置（BUG-203） | 逐文件地板挡住拆文件/删内部防御分支；直接废除会丢「不回归」保护 | 改域/公开 Seam 级地板：仍须有「不回归」机械判据与改名/删除防绕过；键与判据待设计 |
| `tests/repo/structure/mirror.spec.ts` | 2026-11-15：`tests/host`、`tests/client` 镜像 `src` 组；例外表须真对不上 | 只是目录镜像约定 | **不是深 Seam 的硬障碍**（例外表可登记 `tests/client/contract` 等）；保留，别把移除镜像当深化前提 |
| `checks/gates/dist-manual.ts` / `dist-freshness.ts` + `export-dist.ts` | 2026-10-25 RFC：tgz 的 sha256 是收件人唯一字节凭证；`dist-manual` 强制手册含 64-hex sha 并对照本地 tgz；`readiness.manualProductProblem` 要求手册是当前模板逐字节产物（含 `打包日期`） | 若把 sha/date 从 tracked 手册删掉，要同时改 gate 与模板，否则 verify 红 | 需设计「手册只由版本/模板确定，sha/date 移入发布时生成的 manifest 或旁文件」，并改 `dist-manual` / `readiness` 判据；尚未原型 |

**G2 结论**：原蓝图的「退役零收益门禁」「取消 SLACK_FLOOR」「放宽覆盖率/守卫棘轮」都不能按字面执行——每一项都有它买来的收益，必须先给等价或更优的承接机制。下一步（G3）：为上述承接设计做一次性原型/红测试并预注册预测。

## 8. G3 原型 / 红测试 / 预注册预测（2026-12-28 round 2）

一次性脚本住 `runtime/tmp/`（gitignored，不改生产代码）。

### P1 · `doc-budget` 空置下限确实在瘦身场景判红

- 实树：当前规则下 0 条 FAIL。
- 模拟把 `docs/policy.md` 裁到 75%（11,841 B / cap 16,384 B = 72.3%）：当前规则 → `FAIL doc-budget: docs/policy.md 11841B 只占上限 16384B 的 72%（空置 >20%：按现行内容下调上限，或 Note 论证保留）`。
- 候选规则（删 `SLACK_FLOOR`；保留 cap 与 docs 5% headroom）→ PASS；若同时删 `HEADROOM_FLOOR` 也 PASS。
- 预注册预测：改后「把任一 docs 文件裁到 <80%」必须不再红；「内容超 cap」仍红；「单行 >350 字」仍红；`pnpm verify` 其余门禁不变。
- 待定：空置信号以 `WARN` 保留还是只留只读审计（当前 0 份文档会触发 WARN；瘦身时会触发）。

### P2 · `requirements-check` 与校准集 ID Schema 分裂，且表现为「空真空通过」

- `checkRequirements` 对 `layer: PRD` + `### PRD-REQ-01` + `- source: StRS-01` 的文档：`ok: true`、`definitions: 0`、`errors: 0`（**静默真空通过**）。
- 同文档改成 `### REQ-001`：`ok: false`、`definitions: 1`、error `悬空 source REQ-001 → StRS-01`。
- 结论：校准稿的 `PRD-REQ-01` / `StRS-01` / `SYRS-01` 等 ID 在现有 `requirements-check` 里**一个定义都认不出来**——Layer 1 下沉前必须先统一 Schema，且要补「零定义不得通过」的 fail-closed。
- 预注册预测：统一 Schema 后，同一校准快照必须产出 ≥1 个定义并对悬空边报错；零定义快照必须红。

### P3 · `bug-coverage` 快照（毕业账本输入）

- `coverageReport` 实跑：`total 1204, covered 1099, uncovered 105`；105 条 uncovered 全部 `opened: —`（冷账旧卡）；`opened >= 2026-11-15` 的 1,029 条全部 covered，新修缺口 0。
- 基线 `tests/support/bug-coverage-baseline.json` 仍是 2026-11-14 的 `covered: 76 / total: 181`（只升不降门禁早已被 1,099 远超）。
- 推论：毕业账本要能同时数「标题具名守卫」与「graduation 记录」，并保留「新修 BUG 必须有可追溯承接」的守卫；schema 草案（下一轮）：`{bug, test, kind, proof, redRecord}`，`test` 必须存在且含对应 `BUG-nnn` 锚点。

### P4 · `validate_deliverable` 可直接复用 `gateToolCall`（同一条 `present` 判据）

- `gateToolCall({name:'present', arguments:{files:[{path:...}]}, cwd:ws}, deps)` 接真实 `readCompanyFileAt` / `validateProductDocs` / `checkRequirements` / `listCompanyDraftsAt` / contentDir，在临时 fixture 上实跑：**6.8 ms** 返回 deny（缺层/悬空/未覆盖等逐条 reason）；删掉 `meta.md` 后 **1.1 ms** 返回 `交付前校验未过…meta.md 缺失`。
- 结论：`validate_deliverable` 不是新判据，而是把既有 `gateToolCall` 以只读工具暴露给模型（同一 deps、同一条 `present` 判据）；不需要造第二套校验。结构化错误码/字段级 JSON 仍需设计（当前 reason 是字符串）。
- 预注册预测：工具上线后 `present` 的 deny 率下降、`retryMasked` 下降；若 deny 率不降，说明模型没调用工具（非判据问题）。

### P5 · `init_motion` 输入契约原型（可复用既有校验器）

- 现有 `isValidDeliverableSlug`（`packages/company-pack/src/lib/accounting/signoff.ts:275`）+ content 目录枚举（`product-types` = business-software / hardware-software；`delivery-modes` = project-services / managed-service + 默认 `productized`）+ 各产品类型 `check-rules.json` 的 `layers` 白名单。
- 原型 `planInit(input)` 实跑 6 例：合法 → `{ok:true, files:['meta.md','drafts/ceo.md']}`；`Bad Slug` → `INVALID_SLUG`；未知 productType → `UNKNOWN_PRODUCT_TYPE`；未知 deliveryMode → `UNKNOWN_DELIVERY_MODE`；business-software 里写 `SyRS` → `LAYER_NOT_IN_TYPE:SyRS`；hardware-software 允许 `SyRS`。
- 结论：`init_motion` 的输入校验可全部复用既有校验器；剩余设计是「失败时不落半成品目录」（先全量校验再写）与写路径复用 `companyWriteBlockReason` / 工作区围栏。

### P6 · `notes:for` 排序实测

- `pnpm notes:for src/host`：**17 篇**、只显示前 12 条（`slice(0,12)`）；显示首条是 2026-11-01，**最新 2026-12-27 的 Note 被隐藏**。`--json` 同序（tier + 文件名升序）。
- 预注册预测：改按 `gitCommitTime` 降序后，前 12 条包含 2026-12-27；同时间按文件名 tie-break；`--json` 同序。

### P7 · `escape-ledger` FixBites 丢失实测

- L0 `fixed_bugs/` 中 **42** 张卡 `extractPriorBugRefs` 非空；`buildPrunedColdBugsForStats` 生成的 **1,146** 条 cold 记录 **0** 条带 `priorBugRefs` → GC 后 FixBites 丢失。
- 预注册预测：`escape-stats.json` 持久化 `priorBugRefs` 后，冷账仍可复算 FixBites。

### P8 · 毕业账本机械验证原型

- 以 `tests/client/contract/attention-parity.property.spec.ts` 的一个标题为例：文件存在 true、标题存在 true、`// 负例留证 … BUG-1217` false、已有标题守卫 true → graduation 无效（双通道 + 无负例留证）。
- 结论：判据可复用现有 parser 与正则；rev2 合同规定 `testTitle` 精确匹配 + 文件内负例留证 + 悬空检查 + 双通道红。

### P9 · `notes:for` 按 gitCommitTime 降序模拟

- `--for src/host --json` 17 hits，每篇 `git log -1 --format=%ct` 降序（tie-break file 名）→ 首条 = 2026-12-27；top 12 含最新 Note。当前顺序首条 = 2026-11-01。

### P10 · FixBites 持久化数据模拟

- 42 张 L0 卡 `priorBugRefs` 非空；若 `escape-stats.json` 桶加 `priorBugRefsByBug` 并由 `expandBucketRecords` 透传，则 cold 记录 `isFixBite = priorBugRefs.length>0` 可保持 true（1,146 条当前为 0）。

## 9. G5 独立双轴盲审（round 4）

两路 fresh-context 只读子代理（Spec+Interrogate / Standards）对 `ff8e5e4c` 的合同与审计盲审：

- **Spec+Interrogate：BLOCKER=4** — ① R2-W1 合同比蓝图窄，4 项未分派；② W1-C/W1-D 仍是无 G3 原型的 C 级假设；③ W1-A 无理由考古地放宽 HEADROOM_FLOOR；④ W1-C/W1-D G4 不完整、判据不可证伪。
- **Standards：BLOCKER=5** — ① HEADROOM_FLOOR 无考古；② 毕业账本不复制 guard-red-record 防作弊；③ W1-C 无单一机械覆盖谓词、旧文档口径未同步；④ W1-D 无 G3/G4；⑤ 验收缺 gate-change-definition 完成面（同 diff Note、真树红→绿、gate-mutation、`pnpm verify && pnpm test:checks && pnpm test tests/repo/`）。
- **Advisories**：gates-negative 仍断言空置红；「1,099 covered 不回退」基线仍是 76；W1-B 的 Note 骨架唯一家是 `notes/README.md`；`docs/policy.md` 不得链 `_backlog/`；docs/AGENTS 只剩 61B；审计状态文本自相矛盾；mtime 排序不确定；coverageReport 非毫秒级；术语「预约定 Seam」；README 仍引 G1 不复现数字与已失效的 Class 13 错桶断言；P4 计时不可复现。
- **处置（rev2 合同）**：只删 `SLACK_FLOOR`、保留 `HEADROOM_FLOOR` FAIL；4 项蓝图未覆盖项显式拆出 W1-F..I；毕业账本改为机械判据（testTitle 精确匹配 + 文件内 `// 负例留证` + 悬空检查 + 双通道红）；W1-D 补 P6/P7 与 G4；验收补 gate-change-definition 完成面；README 数字与 Class 13 断言修正。**待重跑 G5 盲审确认 BLOCKER=0。**

## 10. G5 第二轮复审（rev2 后）

- **Spec：BLOCKER=3** — scope 与 HEADROOM 已修；仍开：W1-C/W1-D 的 G3 原型不足（P6/P7 只是现状测量，P8 只测了无效例）；W1-C/W1-D 的 G4 仍不完整（缺 gate owner / escape-stats schema / 可判基线）；**N1：SLACK_FLOOR 裸删无承接**。
- **Standards：BLOCKER=3** — gate-change-definition 完成面仍缺（`gate-mutation.test.ts` 未提；W1-C 缺 verify/test:checks）；N1 同；N2：`docs/AGENTS.md:33` 同步句在 rev2 丢了。
- **rev3 响应**：SLACK_FLOOR → 非阻塞 WARN（warn 缺席则 fail-closed）+ docs/AGENTS.md 同步；W1-C 增机械 owner（guard-red-record 读 graduation）+ gate-mutation + 实测基线；W1-D 确定 `priorBugRefsByBug` schema 与失败路径 + P9 原型；修 stale 文本（W1-A2、第 40 行、W1-F..I）。
- **待第三轮 G5 复审确认 BLOCKER=0。**

### G5 第三轮复审（rev3 后）

- **Spec：BLOCKER=2** — W1-C/W1-D 的 G3 仍缺「positive graduation 真跑过 guard-red-record / coverageReport」与「已执行的 FixBites 持久化结果」；新 blocker：`guard-red-record` 的 `claims` 只数标题守卫，graduation-only 时仍会 `claims===0` 误红（rev3.1 已补并集计数）。
- **Standards：BLOCKER=0** — 前两轮 blocker 全部 FIXED。非阻塞提醒：`ColdEscapeBugRecord` 缺 `priorBugRefs` 字段（rev3.1 已补）、blueprint 写「4 项」而合同列 5 项、blueprint 仍写「取消 SLACK_FLOOR / 恢复合理留白」（rev3.1 已改口径）。
- **下一步**：做 positive graduation 原型（临时 fixture 跑 `guard-red-record` 与 `coverageReport`）与 executed FixBites 模拟，再复审。

### P11 · graduation 正向原型（临时 worktree，未改主树）

- 用 `git worktree add --detach runtime/tmp/w1c-proto HEAD` 建临时工作树；在 worktree 的 `tools/lib/repo/bug-coverage.ts` 加 `readGraduation` / `testTitleIndex` 并把 graduation 并入 `coverageReport`；`checks/gates/guard-red-record.ts` 读 graduation 校验并把有效 entry 并入 `claims`。
- 临时 fixture：tests/demo/demo.spec.ts 有 `it('covers history bound')` + `// 负例留证 2026-12-28：… BUG-1217 …`；tests/support/bug-graduation.json 一条 entry；_backlog/_archive/fixed_bugs/BUG-1217-demo.md status 已修。
- 实跑结果：positive → `OK guard-red-record ×1 条守卫声明`，`coverageReport total 1 covered 1`（covered id 1217，guards = tests/demo/demo.spec.ts）；no-red-record / wrong-title / dual-channel → 全部 FAIL。
- 结论：graduation-only 正向路径、机械校验、union claims 与 coverage 计数均跑通（worktree 原型；主树未改）。

### P12 · FixBites 持久化已执行模拟

- 当前 cold 1,146 → fixBites 0；L0 42 张有 `priorBugRefs`；按 `priorBugRefsByBug` 持久化模拟 GC 后 fixBites = **42**（无持久化 = 0）。
- 结论：schema 设计能把 42 个 FixBites 保留下来。

**G5 第四轮复审**：Spec BLOCKER=1（P12 仍非执行型）→ 已由 P13 补；Standards BLOCKER=0。**G5 第五轮复审待做；G1–G5 未全绿，不改生产代码。**

### P13 · `priorBugRefsByBug` round-trip 已执行原型（临时 worktree，未改主树）

- 在临时 worktree 的 `tools/lib/repo/backlog-ledger.ts` 加 `priorBugRefsByBug` 到 daily/undated 桶允许键、`EscapeStatsBucketBase`、`ColdEscapeBugRecord.priorBugRefs`，并在 `parseStatsBucket` 校验形状、`expandBucketRecords` 透传。
- 实跑 `parseBacklogEscapeStatsFile → buildPrunedColdBugsForStats → isFixBite`：带 `priorBugRefsByBug: {'BUG-1217': ['BUG-1185','BUG-1189']}` 的桶 → problems=0，cold record 带 `priorBugRefs`，isFixBite = 1；不带 → isFixBite = 0；非法 key `NOTBUG` → problems=1（`key 必须是 BUG-nnn`）。
- 结论：schema 透传在真实 parser/expand 代码路径上跑通（worktree 原型；主树未改）。**G5 第五轮复审待做。**

### P14 · Writer 侧 priorBugRefsByBug 往返原型（临时 worktree，未改主树）

- 在临时 worktree 的 `tools/lib/repo/backlog-ledger.ts` 补 writer 侧：`PrunedFixedBugStatInput.priorBugRefs`、`MutableBucket.priorBugRefsByBug`、`seedBucketFromBase` / `addBugToBucket` / `finalizeBucket`、`renderBacklogEscapeStatsFile` 的 `canonicalDay` 保留该键。
- 实跑 `rollEscapeStats → render → parse → buildPrunedColdBugsForStats → isFixBite`：rolled bucket 含 `priorBugRefsByBug`；rendered 含该键；parsed problems=0；cold[0].priorBugRefs = `["BUG-1185","BUG-1189"]`，isFixBite=1；用 prev 再 roll（seed 路径）仍保留 `priorBugRefsByBug`。
- 结论：writer 侧传递与 save→read 往返跑通（worktree 原型；主树未改）。**G5 第六轮复审待做。**

## 11. G5 收口：双轴 BLOCKER=0（HEAD 301e5138）

- **Spec+Interrogate 第六轮：BLOCKER=0**（第五轮 writer 侧 blocker 由 P14 修复；无新 blocker；advisories：stale round 文案、W1-D 加 `BugCardMeta → prunedFixedStats` 提取链回归）。
- **Standards 第四轮：BLOCKER=0**（advisories：保留 P11–P14 脚本/transcript、单一读家、blueprint 措辞）。
- **G1–G5 全绿** → 可以进入 R2-W1 实施（W1-A→W1-B→W1-C→W1-D）。
