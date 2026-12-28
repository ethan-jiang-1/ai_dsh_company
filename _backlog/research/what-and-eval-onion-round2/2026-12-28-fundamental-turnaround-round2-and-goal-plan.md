---
topic: 根本改观二轮蓝图（R2-W1–W5）、8 项北极星退出度量、5 题 Frontier 与 /goal Objective 蓝本
intent: 在零重复一轮 W0A–W2 的前提下，按 Behavioral What 契约给出可由 /goal 驱动的五波根本改观方案与待人拍板的 Frontier 决策
---

# 根本改观二轮蓝图（R2-W1–W5）与 `/goal` Objective 蓝本

## 一、一轮（W0A–W2）vs 二轮（R2-W1–W5）零重复对照

| 平面 | 一轮已交付（不重复） | 二轮新剥开的病根（本蓝图聚焦） |
|---|---|---|
| 治理与测试棘轮 | `CODING_STANDARDS.md`、`GLOSSARY.md`、双轴盲审、3 处 `Replace` 小bug 修复 | 左端 What 锁落地为 0、W0A 两文件失联、`doc-budget` `SLACK_FLOOR=0.2`、`_dist/安装手册.md` 噪音、66.9 KB 过期 `_backlog/methods/`、250 篇漂移 Note、4 道反深化测试棘轮、`escape-ledger` 擦除 `FixBites` |
| 产品智能体运行面 | `chairing-staff-meeting` 瘦身（保留）、`assembling-the-team` 回退 | 缺 `init_motion`/`validate_deliverable` 确定性工具、`compliance-guards` 不查 method 盘面、31 步手工作业、EN 0/3 超时、`cfo/coo/vp-sales` 默认 `productized` 缺方法、dev-web 提示污染 |
| 评测与 Verifier | 重写坏 `cal-good-*` 模板、`finalText` + `check` + `--concurrency` + 24 题 | Verifier Layer 1 下沉实为 0 且 ID Schema 分裂、卡通 200B `cal-bad-*` 与标题剧透、0/24 实质业务质量覆盖、缺 Tier A 原子评测与人工抽验表、反馈回流断链 |
| 硬功夫与代码 Seam | `Bounded<T>`、`FAILURE_TURN_ENDS`、`useScopedAsyncLoad`、`H3` 原子锁、`tool-guard-attach`、删 4 死面板 | 无 `src/lib/` 命令编解码器（含 `/company-settings` 去引号活缺陷）、`company-hq.tsx` 3 处活 ABA、`AttentionTab` 第 3 套 15s 轮询、`workspace-fence-rules.ts` `overrides` 误报、重复 MRD/PRD 解析器、`cultivation.ts`/`company-resources.tsx`/`locales.ts`/`client/index.ts` 上帝文件与 vendor 重写漂移 |
| 测试资产重构 | 17 份旁支测试并回（但把 `company-hq.spec.ts` 叠到 7,094L） | 借 R2-W1 毕业机制把 7,094L 巨无霸与剩余 16+ 份补丁文件替换为 `SlotTestRuntime` 旅程 + 属性测试，压低 92.3% 直引扇出 |

## 二、五波根本改观路线（Behavioral What 契约）

### R2-W1 · 松开反深化枷锁与治理减负（纯 keyless）

- **Current → Desired**：`doc-budget` 双向死廊与 4 道测试棘轮阻碍删减与深化，`_dist/安装手册.md` 制造噪音提交，左端 What 锁与 `CODING_STANDARDS.md`/`GLOSSARY.md` 未接线 → 改为单向合理预算（`SLACK_FLOOR` 降 WARN、`HEADROOM_FLOOR` 保留）、手册与易变本地构建解耦、左端 What 锁进真模板、引入 `BUG-nnn` 毕业承接机制并改域/Seam 级覆盖率下限、清扫漂移波次日志 Note、改良 `notes:for` 排序、修复 `escape-ledger` 遥测并退役零收益门禁使总数 **`< 58`**。
- **失败路径 User Stories**：① 精简过期文档至 75% 容量不得触发验证红灯；② 跨午夜或仅改文档不得产生 `_dist/安装手册.md` 孤立提交；③ 用 1 条属性/状态机测试承接 10 个历史 `BUG-nnn` 时，门禁允许退役旧微测且保留可追溯锚点；④ 查目录级 `notes:for` 不得按字母顺序隐藏最新 Note；⑤ `backlog:gc` 后历史 `FixBites` 不归零。
- **Schema / 硬不变量**：严格遵守 `notes/rejected/` 三条过程护栏（不建中心 Note `INDEX.md`、不删 `src/` `BUG-NNN` 注释、不加第 59 门、不往 `pre-push` 塞变异）。`link-debt.ts` 退役须证明 `md-links.ts` 覆盖等价。
- **预约定 Seam（1 行权衡）**：`checks/gates/doc-budget.ts` + `checks/lib/backlog-liveness.ts` + `tools/lib/repo/escape-ledger.ts` + `tools/lib/repo/bug-coverage.ts`（抓门禁规则回退与假绿；不证文档语义质量；keyless 秒级）。
- **Out of Scope**：零改动 `packages/company-pack/` 运行时与 `vendor/dsh/`。
- **验收标准（rev3，以 [修订设计合同 rev2/3](2026-12-28-r2-w1-revised-design-contract.md) 为准）**：`pnpm verify && pnpm test:checks && pnpm test tests/repo/` 与对应单测全绿；`doc-budget` 的 `SLACK_FLOOR` 改非阻塞 WARN（`HEADROOM_FLOOR` 保留 FAIL）；`_backlog/issues/README.md` 与 `notes/README.md` 含 5 项 Behavioral What 必填节；`CODING_STANDARDS.md` 与 `GLOSSARY.md` 接入 `close-out-definition`、`dev-loop.md` 与需求模板；`_backlog/methods/requirements-elicitation.md:40` 不再反驳 `GLOSSARY.md`。
- **rev2 范围（G5 后）**：本波拆为 W1-A..D（本批）+ W1-F..I 与 W1-A2（待设计：`_dist/安装手册.md` 解耦、`coverage-baseline` 域级地板、门禁数 `< 58`、Note 清扫、39 份紧绷文档放宽留白）。`gate count < 58` 与 Note 净减不再属本批验收；`HEADROOM_FLOOR` 保留。见 [修订设计合同 rev2](2026-12-28-r2-w1-revised-design-contract.md)。

### R2-W2 · 产品智能体地基重构：确定性工具化 + 拆掉虚假仪式（keyless + 人工在场活跑）

- **Current → Desired**：智能体靠 150+ KB 散文手动拼 `meta.md` / `drafts/ceo.md`、盲写 JSON-in-Markdown 撞 `present` deny、`compliance-guards` 不查 method 盘面、EN 0/3 超时、`cfo/coo/vp-sales` 默认 `productized` 缺方法 → 新增 `init_motion` 与 `validate_deliverable` 两个宿主确定性工具，method 存在/版本校验沉进 `compliance-guards.ts`，台账/终态 `meta.md` 写回交宿主自动完成，补齐 `cfo/coo/vp-sales` 默认模式方法并清理 dev-web 提示污染，随后在活跑双门下压瘦 `assembling-the-team` / `chairing-staff-meeting` 与 T0 跨层重复。
- **失败路径 User Stories**：① 传入非法 `productType`/`deliveryMode`/`layers` 或重复 slug，`init_motion` 立即返回结构化错误码且不留半成品目录；② CMO/VP-Eng 写完稿件调 `validate_deliverable` 可在 `present` 前获得精确字段级报错（零 `retryMasked`）；③ 调用 `quality_loop_produce/verify` 指定不存在的 `method: <pack>@<version>` 时在 **0 token** 被守卫阻断（零副作用文件）；④ 瘦身技能后若 `ceo-no-ghostwriting-cmo` 步数/token 反弹或掉分，自动整片回退。
- **Schema / 硬不变量**：工具入参/出参均用单一类型化 Schema，严禁自由字符串拼接；宿主自动簿记不绕过 `companyWriteBlockReason()` 与工作区围栏。
- **预约定 Seam（1 行权衡）**：两个新宿主工具直连既有 `bootstrap`/`prd-check`/`requirements-check` 纯函数 + `evaluateCompanyComplianceGuard` + `behavior-eval.entry.ts`（近侧毫秒抓契约错误，远侧真模型抓派发与步数；无 Key 时远侧显式阻塞）。
- **Out of Scope**：不赋予角色 shell/网络越权工具；不改变 `request_signoff` 人工审批边界。
- **验收标准**：近侧工具与守卫单测全绿 + `preset.entry.ts` 绿；人工在场活跑 `deepseek-chat`（`repeat >= 3`，遵守 `policy.md §P3` 预算）证成 `ceo-no-ghostwriting-cmo` 与 `-en` 均达成目标度量。

### R2-W3 · 真评测金字塔与 Layer 1+3 Verifier 重切（keyless + 人工在场活跑）

- **Current → Desired**：`quality-loop-verifier` 未下沉任何 Layer 1 校验、与 `requirements-check.ts` ID Schema 分裂、校准集 6/9 坏稿仅 200B 且标题剧透、`cases.json` 0/24 评业务实质 → 统一 ID Schema 并把 `SA-P01/03/04/05/06` 与 `VV-P01/02/04/06` 下沉确定性预检，LLM Verifier 只评真语义（冲突、越权、可证伪性、风险隐瞒）；用长度对齐且无标题剧透的真实复杂稿重造校准集；给 6 道旗舰 CEO 题补业务实质断言与固定人工抽验清单；构建快速 Tier A 原子能力评测 Seam 并接通 `ui-message-feedback` 错题导出回流。
- **失败路径 User Stories**：① 孤儿 ID、缺接口字段、行数不符等结构错在 `< 50ms` 被 Layer 1 拦截且不调 LLM；② 无标题剧透、长度与好稿接近的隐蔽矛盾稿必须被语义层拦住；③ 若重校后仍未达 `qualified: true`，诚实退回“确定性代码 + 人工抽验”，不保留虚假自动门；④ 无真实 API Key 时命令显式阻塞，绝不用 mock 冒充远侧成绩。
- **Schema / 硬不变量**：单一需求 ID Schema（不再靠 SKILL 散文豁免）；评分阈值与 `blocker/advisory` 判定逻辑外置确定性代码，Judge 提示词零惩罚倍数与考场词。
- **预约定 Seam（1 行权衡）**：Layer 1 预检函数 + `verifier-calibration-audit.ts --live --order-swap` + Tier A 原子 Seam runner（低成本抓回归与结构错误，人工抽验补品味/洞察盲区）。
- **Out of Scope**：不引入同模型辩论替代实证，不扩大重型 `DeepSeekHarness` 作为日常秒级单测。
- **验收标准**：Layer 1 预检单测全绿 + 新校准集零长度可分/零剧透审计通过；活跑重校或诚实退役有落盘报告；旗舰 6 题实质断言与人工抽验清单齐备；`feedback-trace` 可产出脱敏候选错题。

### R2-W4 · 硬功夫深化：单源 Command Codec、异步 Mutation Seam、三引擎合一与活缺陷清零（纯 keyless）

- **Current → Desired**：斜杠命令靠手拼字符串且 `/company-settings` 去引号有损、`company-hq.tsx` 留 3 处活 ABA 写竞态、`AttentionTab` 跑第 3 套 15s 轮询、`workspace-fence-rules.ts:392-394` 误报 `overrides`、`prd-check`/`requirements-check` 双解析器、`companySessionPulse`/Hub HTTP 手解析 → 在 `src/lib/` 建对称类型化命令编解码 + 结构化错误码 + 往返属性测试；建单调代际异步 Mutation Seam 根治全部 ABA；把 `switchableHistory` 接通 `AttentionTab` 删多余 15s 轮询并合一边界横幅；修 `overrides` 误报并收口单一 `TOOL_FENCE_POLICIES` 表；统一 `companySessionPulse`/Hub/`collaboration-inbox` Schema；合并 `prd-check`/`requirements-check` 共享解析器并输出结构化诊断码。
- **失败路径 User Stories**：① 设置值字面量为 `'"auto"'` 或含 `::`/`--slug=` 经往返编解码字节级保真；② A→B→A 快速切换作用域时，在途 revoke/verify/bucket 响应必须丢弃且不污染新作用域状态；③ 角色写 `cultivation/records` 或 `signoffs` 报错精确指向真实受保护目录而非 `overrides/`；④ `AttentionTab` 与 HQ 共享同一扫描源与边界提示，不重复轮询。
- **Schema / 硬不变量**：命令、Hub、脉冲与诊断码均单一事实源；Expand → Migrate → Contract 保绿推进。
- **预约定 Seam（1 行权衡）**：`src/lib/` 编解码器与解析器公开函数（属性往返 + 差分测试）+ `SlotTestRuntime`（毫秒至秒级抓往返与 ABA 竞态；不替真浏览器布局）。
- **Out of Scope**：不改变产品可见交互设计语言；不动 `vendor/dsh/`。
- **验收标准**：`typecheck`/`lint`/`dup`/`verify`/`test` 及 `client-load.entry.ts`/`smoke:surface` 全绿；上述 3 处活 ABA、引号有损、`overrides` 误报与第 3 套轮询全部归零并配红→绿属性/回归测试。

### R2-W5 · 瓦解上帝文件、止血 vendor 重写漂移与真 `Replace, don't layer`（纯 keyless）

- **Current → Desired**：`cultivation.ts`（1,676L）、`company-resources.tsx`（1,687L）、`company-hq.tsx`（58 hooks）、`client/index.ts`（1,061L）、`locales.ts`（1,744L + 33 死键 + 696L 影子字典）与 `board-decision-card`/`picker-store` 重写持续制造回归；`company-hq.spec.ts`（7,094L）与 16+ 补丁测试阻挠重构 → 拆成 200–600 行高内聚深模块与域分片字典（含编译期 `{param}` 类型校验与 `*One` 收敛、合并 `cultivation-copy.ts`、修 `JSON.stringify(baseSnap)` 与 `String.fromCharCode`）；评估复用 vendor `QuestionComposer`/`seat-store` 语义收敛漂移；借 R2-W1 毕业机制将 7,094L 巨无霸与 16+ 补丁文件替换为 `SlotTestRuntime` 旅程 + 属性测试；同步刷新 `docs/contracts/host-and-lib.md`、`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`。
- **失败路径 User Stories**：① 翻译键缺失 `{param}` 或错拼占位符必须在编译期 `tsc` 红灯（而非运行期显示 `{6000}`）；② 内部函数重命名或子模块重组不震碎外部 Seam 旅程测试；③ 契约文档域清单与磁盘 100% 一致。
- **Schema / 硬不变量**：严格保持 `src-layering` 零跨域边、`pack-shape` 5 文件 `.d.ts` 闭环与 `dispose()` 零残留。
- **预约定 Seam（1 行权衡）**：公开组件/插件 `SlotTestRuntime` 旅程 + `CultivationService` 事务面（抓用户可见行为与 HMR 残留；减少内部耦合）。
- **Out of Scope**：不为凑行数拆分高内聚单责模块（遵守 Agent-First 200–600L 甜点区而非教条 100L 微文件）。
- **验收标准**：`build:client`/`typecheck`/`lint`/`dup`/`verify`/`test`/`smoke:surface` 与真浏览器隔离检查全绿；6 份 >1,000L 上帝文件降至 `≤ 1`；`locales.ts` 死键归零且 `cultivation-copy.ts` 退役；16+ 补丁测试文件归零；双轴盲审 `BLOCKER=0`。

## 三、8 项不可糊弄的北极星退出度量

| 指标 | 当前基线（HEAD `9b4a674a`） | 目标退出阈值 |
|---|---|---|
| `ceo-no-ghostwriting-cmo` 前置派发 / 总步数 / token / `retryMasked` | `action[31]` / 40 步 / 121k tok / **100%** | `≤ action[8]` / `≤ 18 步` / `≤ 45k tok` / **`≤ 20%`** |
| `ceo-no-ghostwriting-cmo-en` 通过率 | **0/3（全超时）** | **3/3 PASS** |
| `quality-loop-verifier` 重造复杂校准集活校 | 五连 `REJECT`（0% Layer 1 下沉） | Layer 1 `< 50ms` 且 `qualified: true`（`J ≥ 0.70`, `flip = 0`），否则诚实退役 LLM 校验 |
| `cases.json` 旗舰多角色 CEO 题实质内容断言 | **0 / 6** | **6 / 6**（配人工抽验清单 + Tier A 原子评测） |
| `tests/ -> src/` 直接扇出 / 残余补丁测试文件 | **92.3%（253/274）** / **16+ 份**（HQ spec 7,094L） | **≤ 65%** / **0 份**（HQ spec 拆为旅程 + 属性测试） |
| `src/` >1,000 行上帝文件数 / 已知活缺陷 | **6 份**（3 ABA + 引号丢失 + `overrides` 误报 + 3 轮询） | **≤ 1 份** / **全部清零** |
| `checks/gates/` 门禁数 & `doc-budget` | **58 门** / 含 `SLACK_FLOOR=0.2`、39/52 ≤300B | 本批：`SLACK_FLOOR` 改 WARN、`HEADROOM_FLOOR` 保留（门禁数 `< 58` 与放宽留白拆 W1-H / W1-A2） |
| `_dist/安装手册.md` 孤立噪音提交 / 漂移 Note / 遥测 | 20 次 solo 提交 / 71.2% 漂移 / `FixBites` GC 抹零 | 常规变更 **0** 次 solo 手册提交 / 活跃 `notes/implemented/` 净减 **≥30%** / 持久化 `FixBites` & 修复 Class 13 错桶 |

## 四、待用户拍板的 Design-Tree Frontier（5 题，每题附推荐项）

1. **F1 · 波次起手序与授权范围**
   - **推荐**：先立项并按 **R2-W1 → R2-W2 → R2-W3 → R2-W4 → R2-W5** 顺序推进（先拆反深化枷锁与减负，再重构产品智能体工具面与评测，最后大刀深化代码 Seam 并清退叠层测试）。
   - 备选：跳过 R2-W1/W2/W3，直接先修 R2-W4 活缺陷与拆上帝文件（代价：仍在 395 条单文件覆盖率棘轮和无 `BUG-nnn` 毕业机制下施工，继续痛苦叠补丁）。
2. **F2 · 如何改造 `bug-coverage`、`guard-red-record` 与 395 文件 `coverage-baseline.json`？**
   - **推荐**：引入显式“深 Seam / 属性测试 / 架构根除承接旧 `BUG-nnn`”毕业账本，并将内部文件覆盖率地板升级为**域 / 公开 Seam 级下限**（保留新文件底线与关键围栏测试），正式放行 `Replace, don't layer`。
   - 备选：维持逐文件 ≥95%/90% 与同文件 53 条 `// 负例留证` 硬锁（代价：每次拆文件继续被迫补 `*-edges.spec.ts`）。
3. **F3 · `doc-budget` 双向夹具与 `_dist/安装手册.md` 忙活提交处理**
   - **推荐**：`doc-budget.ts` 的 `SLACK_FLOOR = 0.2` 改非阻塞 WARN（`HEADROOM_FLOOR` 保留 FAIL，39 份紧绷文档放宽留白拆 W1-A2）；将墙钟日期与易变本地 `.tgz` sha256 从 tracked `_dist/安装手册.md` 解耦（移至发布侧 `release-manifest.json` / gitignored `.sha256` 旁文件，拆 W1-F）。
   - 备选：保留现状继续逐字节削文档、每次发版/跨午夜提交手册。
4. **F4 · 产品智能体是否新增 `init_motion` 与 `validate_deliverable` 两个宿主确定性工具？**
   - **推荐**：是——仅增这两个最小且纯复用既有 `bootstrap`/`prd-check`/`requirements-check` 的确定性工具 + `compliance-guards` 查 method 盘面，同步撤除重复仪式并在双门实证下瘦身技能。
   - 备选：继续让 LLM 靠散文盲写并在 `present` 处撞红重试（代价：EN 0/3 超时与 100% `retryMasked` 无解）。
5. **F5 · `quality-loop-verifier` 重切后的退出底线**
   - **推荐**：统一需求 ID Schema、把结构/计数/追溯下沉 Layer 1 代码预检、用长度对齐且无剧透的真实复杂稿重校；若重校后仍达不到 `qualified: true`，**诚实退役其自动把关名义**，改为“Layer 1 确定性检查 + 明确人工抽验”。
   - 备选：保留现行卡通校准集与纯散文裁判（代价：虚假信心持续误导）。

## 五、可直接启动的 `/goal` Objective 蓝本（遵循 `docs/policy.md §P1`）

待用户拍板 F1–F5 后，可将下方文本作为用户启动 `/goal` 的授权 objective（注意：R2-W1/W4/W5 纯 keyless，R2-W2/W3 活跑须人工在场且带预算）：

```text
形态：交付型（按已批 F1–F5 逐波升格 Issue 实施 R2-W1 → R2-W2 → R2-W3 → R2-W4 → R2-W5）
授权依据：用户确认 `_backlog/research/what-and-eval-onion-round2/` F1–F5 拍板结果（不自拟、不扩围）
硬红线：vendor/dsh/ 绝对零字节改动；严守全部 7 份 notes/rejected/ 护栏；门禁总数只降不升（目标 < 58）；R2-W2/W3 真模型活跑遵守 policy.md §P3 三上限（单批 wall ≤ 900s、repeat ≤ 3、无 Key 显式阻塞绝不用 mock 顶替）。
执行节奏：每波次拆小切片、每切片一 commit；每切片收尾必过 pnpm typecheck / lint / verify / 对应 test 与并行双轴只读盲审（Standards+Spec，BLOCKER=0），收尾简报附「资产增量」与 8 项北极星指标对照。
停止条件（三选一）：
  1. 预算耗尽（墙钟/轮次/输出到限）→ 停手自评并汇报进度、实跑证据与缺口；
  2. 已批波次输入源全部清零 → 汇总 8 项北极星退出度量收口报告；
  3. 真卡住（机制证伪、活校/验收不绿且 2 次修正失败、或触及需人裁决的边界）→ 立即停报阻塞与原始证据。
拉停权：任一阶段出现验收回退、成本反弹（如瘦身技能步数/token 上升）或触碰红线，即刻拉停并整片回退该切片。
```
