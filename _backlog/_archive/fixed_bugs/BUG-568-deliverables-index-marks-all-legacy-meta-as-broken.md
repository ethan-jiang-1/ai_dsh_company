---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-568：档案室与 HQ 台账把 62/62 份成品全标成「元信息异常 / 未分型 / 未填写摘要」，真实 meta 内容被整盘判坏

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：Note notes/implemented/bug-fix/2026-12-05-legacy-meta-key-normalization.md
>
> 审查：agent — 独立只读盲审两轮（首轮 8 阻断 + 复审 4 阻断，全部修复后归档）

## 症状

1. 右栏「档案室 → 成品」与 HQ「台账与成品」读同一份 `kb/deliverables-index.json`。当前公司盘 62 份成品**每一行**都带「元信息异常」，类型显示「未分型」，结论显示「（未填写摘要结论）」，另叠「未填 / 待核验 / 未入台账」标签；顶部统计「共 62 · 已发布 2 · 待核验 60」。
2. 盘上事实并非如此：例如 `company-workspace/.dsh-company/deliverables/2026-11-05-reconciliation-product/meta.md` 写有完整的 `类型: 决策`、`结果: 已完成`、`一句话结论: …`；同类中文键 meta 在盘上占绝大多数。
3. 影响：用户打开的是一份“看起来全部损坏、全部未核验”的成品档案，无法按类型/结论筛选与判断；HQ 的“重点成品”同样失真，容易把早就收口的成品误当未完成/未发布。这是“数据错显”，不是审美问题。

## 运行面

`tooling + client`：索引生成（`tools/repo/deliverables-index.mjs` → `tools/lib/company/deliverables.mjs`）与客户端读取（`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`）。

## 复现

```text
1. 打开任一公司会话 → 右栏「档案室」→「成品」。
2. 观察 62 行：全部「未分型 / 元信息异常 /（未填写摘要结论）」。
3. 抽一行打开 `company-workspace/.dsh-company/deliverables/<dir>/meta.md`，可见中文键（类型/结果/一句话结论）内容完整。
4. 运行 `node tools/repo/deliverables-index.mjs` 后检查 `kb/deliverables-index.json`：条目的 `metaProblem` 为「缺行「type:」」、`type/summary` 为空。
```

截图（本机、未入库）：`runtime/uxprobe/shots/panel-001-archive-open.png`、`panel-001-filters-all.png`、`runtime/uxprobe/shots/trunk-002-ledger-hidden-panels.png`（档案室/台账同源）。

## 根因与证据

1. `tools/lib/company/deliverables.mjs` 的 `parseMeta` 用通用键正则把中文键原样存进 `fields`（`类型`、`结果`、`一句话结论`），但 `metaProblemsOf` 只查英文键：
   ```js
   for (const key of ['kickoff', 'type']) { const raw = fields.get(key); ... }
   ```
   于是中文键的合法 meta 被判「缺行 type」；`type/result/summary` 的取值也只读英文键，UI 自然显示空。
2. 客户端的 `metaProblemsOf`（`deliverables-catalog.ts`）与生成器同源同判据，因此索引和面板都坏在同一处。
3. `presented: null`（审计不可得时）被 UI 映射成「待核验」，与 `kb/deliverables-presented.json` 的真实 present 记录也不一致，进一步把状态说重。
4. 盘上 62 个目录的 meta 均为此中文键形态（抽检 3 份 + 索引 62/62 的 `metaProblem` 一致），不是单件坏数据。

## 失败类与同类排查

- 失败类：跨语言键契约漂移 / 数据管道“解析成功但校验只看一种拼写”，把合法数据整批判红（与 BUG-502/503 的“解析器与形状不共享同一真相”同族）。
- 同类扫描：`tools/lib/company/deliverables.mjs`、`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`tools/repo/deliverables-index.mjs` 三处都只认英文键；`presented` 的 null 映射在客户端标签层另有一份。
- 未覆盖轴：英文键的新盘是否完全正常（应正常，本次只测旧盘）；是否存在第三种键拼写。

## 修复方案与范围

- 在**一个**共享入口做键归一（中文/英文别名 → 规范键）后再校验与取值；生成器与客户端都消费同一归一结果，禁止两处各写一份。
- 或在生成器做显式迁移/报告“legacy meta”而非混同“meta 损坏”，并让 UI 区分“旧格式可读”与“真损坏”。
- `presented: null` 与“未核验”分开显示，不与真实 present 台账冲突。
- 补一条 keyless 回归：中文键 meta → 正确 type/summary/result，且 62 份不再全红。
- 不改 `vendor/dsh/`。

**本批落法（2026-12-05）**：在 `packages/company-pack/src/lib/deliverables/deliverables-catalog.ts` 与 `tools/lib/company/deliverables.mjs` 各设一个归一入口（`metaFieldOf` + `normalizeMetaType` / `normalizeMetaResult`），形状检查（`metaProblemsOf` / `validateMeta`）与取值（`buildDeliverablesCatalog`）都经它；归一词表 = 规范值的 zh 目录标签反表（`决策/生产/诊断/口径问答` + 7 个结果词），词表外旧值（`立项评估`、`通过（有条件）`）不猜、仍判红。生成器 `tools/repo/deliverables-index.mjs` 不改（复用同一 catalog 孪生）。对当前公司盘重跑索引后：62 份成品全部有类型、60 份有一句话结论，`metaProblem` 从 62 条降到 5 条（4 条 date-prefix `slug`、1 条 recon-pack 词表外值，都是真数据问题）；另 2 份摘要盘上本就为空。

## 已修判定

对当前 `company-workspace` 重跑索引后，62 份成品中凡 meta 内容合法者不再显示「元信息异常 / 未分型 / 未填写摘要」；`类型/结论/已发布` 与盘上一致；旧格式与新格式都被同一个归一入口解释。

## 修复证据

- 改动面：`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`tools/lib/company/deliverables.mjs`、`tools/lib/company/deliverables-catalog.mjs`
- 红：`pnpm test tests/tools/meta-shape-parity.spec.ts tests/client/data/catalog-contract.spec.ts`（撤掉 `metaFieldOf`/`normalizeMeta*` 归一后实跑：3 failed / 19 passed，旧盘 meta 三处同报「缺行 type」）
- 绿：`pnpm test tests/tools/meta-shape-parity.spec.ts tests/client/data/catalog-contract.spec.ts`（修复后 22 passed）
- 复跑：`node tools/repo/deliverables-index.mjs` → 62 条、0 条「缺行 type」、5 条真数据问题（4 条 `slug` 带日期前缀 + 1 条 recon-pack 词表外值）、2 份摘要盘上本为空
- 提交：commit 297da8d4
