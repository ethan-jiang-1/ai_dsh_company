# Agent Note: backlog 五道门：状态即位置，出口物由门禁钉住

Status: implemented

> Owns: `_backlog/README.md`
> Pin: `checks/gates/backlog-liveness.mjs`
> Supersedes: 无

> （2026-11-02；用户授权「set up goal 推进落地」；`pnpm verify` ALL PASS；红/绿原话见验证节）

上游 = 用户本轮请求 + 外部决定草案 `/tmp/D001-agent-work-item-lifecycle.md`（参考实现 = `ai_dsh_deep_research`，机器本地路径，刻意不链接）。本改动不立 `_backlog` 卡：它改的就是卡的生命周期，立卡会用上它自己定义的门。

## 问题

三件事同时不成立：

1. **状态说不出「已就绪」**。issue 轨活跃值只有 `推敲中` / `等人拍板`，于是「结论 = 做、门票写好、等着实施」只能靠状态行的 `毕业：做` 表达；两张活卡都是这个形状，一张已落地、一张落地中途，frontmatter 看不出来。
2. **门票是半句空话**。门牌写「两张门票由格式承载，门禁查形状」，但 `checks/lib/backlog-liveness.mjs` 的注释自己写着「修复就绪卡缺 `## 已修判定` → 不报警（如实不查）」——`## 验收标准` / `## 已修判定` 全靠自觉。
3. **去向是散文**。D47 的 `rfc｜note｜implementation｜pending｜none` 只活在正文和一条正则里，卡顶没有可枚举的值，机器不知道卡该去哪；研究题名页则完全没有状态。

## 决定

- **五道门 = 共享词汇，三轨保留自己的状态名**（研究 → 定性 → 落地 → 审 → 归档）。统一状态名会丢掉 `修复就绪` 的授权边界，所以只借门、不借拼写。
- **issue 加 `待落地`**：结论 = 做 + 非空 `## 验收标准` + `去向 ∈ rfc｜note｜implementation`。它**不是授权**，也不是任务源（[dev-loop §0.5](../../../docs/guides/dev-loop.md) 同步一句）。
- **研究题名页加 `status: 调研中｜已定性` + `opened`**；`已定性` 必须有非空 `> 结论：`；材料不设 status（材料是证据，不是工作项）。
- **去向 = 封闭集 6 值**（新增 `rejected`，对接 `notes/rejected/`）；写卡顶 `> **结论/去向**：<值> — <落点>`，`待落地` 时落点用 inline code，关闭时换 live 链接（否则 `md-links` 红）。
- **审查三层**：机械不跳；语义审与 Note 必要性同门槛；用户验收按重要性。记录写状态行 `审查：agent｜用户｜跳过 — 理由`，跳过不许写成 verified。
- **门禁六条**（`backlog-liveness`）：`待落地` 门票 + 去向 + 毕业头；`修复就绪` / `修复已落地` 门票；归档做卡的去向值与审查记录（`opened ≥ 2026-11-03`）；题名页状态与结论；材料无 status；状态行镜像与 `毕业：` 封闭头（原有）。
- **根 `AGENTS.md` 换一条流水线行**（83/84 → 83/84，净零）：原「任务源」句与 notes 段合并，写法是门 + 交接点，不是状态机。
- **改口**：2026-10-12 按用户裁定「先格式」延后的「验收在场」检查族（`修复就绪` 必带 `## 已修判定`）本轮开启——当时的重提条件就是「缺验收卡什么都没红」。范围只到两张门票 + 去向/审查，不回溯 `推敲中` 卡。

## 备选方案

- **issue `落地中`**（我上一轮的方案，也被外部草案列为输掉的方案）：把判断记录变成任务追踪器；执行可见性归会话 plan/todo。
- **`待审` 状态**：与 `等人拍板` 重叠，模糊「谁能移动」；审查是守卫，不是位置。
- **新增 frontmatter `request:` 字段**：D47 已定记录家 = 卡顶 `结论/去向` 块，加字段会造第三处真相。
- **统一三轨状态名**：丢掉 `修复就绪` 的授权边界。
- **研究材料加 status**：一份证据一个状态 = 第二个真相源。
- **题名页 `> 状态：` 双写**：frontmatter 就在同页顶部，第二处没有读者。
- **根 `AGENTS.md` 加 8–9 行工作流**（外部草案对参考仓的做法）：本仓预算 84 行且已压过两轮，没有重复可让，只能净零改写。
- **追改已归档卡**：不回头改历史；时间窗生效（`opened ≥ 2026-11-03`），已结卡按原契约。

## 后果

- 活卡迁移：Trajectory 卡翻 `等人拍板`（已落树，待用户验收）；发行对齐卡在本次改动前已归档，不追改。
- `待落地` 与活跃题名页暂无真实卡：验证靠注入红例 + 契约测试；第一张自然卡出现时再校准。
- 风险：`待落地` 变成新停车场。对冲 = 去向只能是三个可行动值 + 卡与载体同变更关闭。
- `审查：` 只能查在场，查不了「审得对不对」；跳过的正当性仍靠语义纪律。
- 模板占位符会被正则门禁当成真记录：初稿的卡模板写了 `> **审查**：（归档时补 `审查：agent` …）`，直接命中 `审查：agent`——已删掉该占位行。今后占位符不得含门禁要抓的 token。

## 验证

红 → 还原 → 绿，2026-11-02 实跑。真树植入四张 `zz-probe` 卡后 `node checks/run-gates.mjs` 原话：

```text
_backlog/issues/zz-probe-ready.md:1 「待落地」卡缺非空 ## 验收标准——门票由格式承载，写不出就不许进落地
_backlog/issues/zz-probe-ready.md:1 「待落地」卡缺去向值（> **结论/去向**：rfc|note|implementation — <落点>）
_backlog/bugs/BUG-999-zz-probe.md:1 「修复就绪」卡缺非空 ## 已修判定——该翻转即门票，先写判据再翻
_backlog/research/zz-probe/README.md:1 缺 frontmatter（status: 调研中|已定性 + opened: YYYY-MM-DD）——题名页是工作项，材料才是证据
_backlog/_archive/settled_issues/2026-11-03-zz-probe.md:1 归档「毕业：做」卡缺去向值（rfc|note|implementation|pending|none|rejected — <落点>）
_backlog/_archive/settled_issues/2026-11-03-zz-probe.md:1 归档「毕业：做」卡缺审查记录（状态行写 审查：agent|用户|跳过 — …；跳过要写理由）
```

删除后：`verify: ALL PASS；2 门无对象（replay-fixture-freshness / replay-ui-freshness）`。豁免方向同时验过：`opened = 2026-11-02` 的已归档发行对齐卡（散文去向、无审查）在场不红。

- `pnpm exec vitest run tests/tools/backlog-liveness.spec.ts`：32 passed（新增 4 例：待落地门、缺陷门票、题名页状态、归档去向 + 审查；原「修复就绪如实不查」例改为「门票在场」）。
- `pnpm test`：124 文件 / 1045 passed / 3 skipped。
- `pnpm verify`：ALL PASS。
