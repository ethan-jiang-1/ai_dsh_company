---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-675：`parseOrgRosterDirectReports` 对 `org.md` 的空缺/移除标注与单人 CEO 全员 fail-open 放行

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 2d5cf803 报 3 项 blocker（中文零编制/脚注白名单/skipLevel 吞节），`b151c588` 改结构判据后清零
>
> **留痕**：commit b151c588

## 症状

公司组织编制单一事实源 `.dsh-company/kb/org.md` 声明未设席或空编时（例如表格行写 `| CFO | 0 | vacant |`、列表写 `- CFO: vacant (not staffed)` / `- COO: removed`，或仅有一行 `- CEO (solo founder)` 零直属高管），`compliance-guards` 对 CEO 调用具名 VP 委托工具（`cfo` / `coo` / `vp_eng` / `vp_cmo` / `vp_sales`）**本应拦截越编拉人**，实测却全部**静默放行**：
1. 只要 `org.md` 正文里提到某职能名（即便写的是 `vacant`、`removed`、`unfilled`、`not staffed` 或人数为 `0`），解析器仍把该职能判为「在编」。
2. 当 `org.md` 存在且非空、但只写了 CEO（无任何 VP 直属高管在编）时，解析器直接回退为「5 位默认直属高管全部在编」，导致单人 CEO 可拉起全部未编高管。

## 运行面

host 工具执行守卫（`packages/company-pack/src/host/delegation/compliance-guards.ts` 中的 `parseOrgRosterDirectReports`）。

## 复现

使用真实 Cordis `Context` + `@deepseek-ai/dsh-tools` `ToolRuntime` + `registerComplianceGuards`，在临时公司盘写入两份真实编排场景的 `.dsh-company/kb/org.md` 后以 `ceo` 身份调用具名 VP 工具：

`pnpm exec tsx runtime/tmp/exp-2026-12-13/wave5-compliance-guards.ts`

实测输出：

```text
=== Target 1C Case 1: Vacant/negated seats in org.md ===
ceo -> cfo (vacant in org.md): {"isError":false,"text":"ran:cfo"}
ceo -> coo (removed in org.md): {"isError":false,"text":"ran:coo"}
ceo -> vp_sales (absent from org.md): {"isError":true,"text":"Error: Out-of-roster delegation blocked: \"vp_sales\" (\"vp-sales\") is not on .dsh-company/kb/org.md (rostered direct reports: cfo, cmo, coo, vp-eng). Update org.md or report the seat gap to the user."}

=== Target 1C Case 2: Solo CEO (zero direct reports in org.md) ===
solo ceo -> vp_cmo: {"isError":false,"text":"ran:vp_cmo"}
solo ceo -> vp_eng: {"isError":false,"text":"ran:vp_eng"}
solo ceo -> cfo: {"isError":false,"text":"ran:cfo"}
solo ceo -> coo: {"isError":false,"text":"ran:coo"}
solo ceo -> vp_sales: {"isError":false,"text":"ran:vp_sales"}
```

## 根因与证据

`packages/company-pack/src/host/delegation/compliance-guards.ts:207-218` 的 `parseOrgRosterDirectReports(orgText)` 实现存在两处结构性 fail-open：

1. **纯全文出现匹配忽略结构化人数与否定/空缺语义**：line 212-215 对整份 `org.md` 做全篇正则匹配 `new RegExp('(?:^|[^a-z0-9-])' + escaped + '(?:[^a-z0-9-]|$)', 'i')`，不区分是否在表头/注释/历史说明/空缺行，也不读取 `content/state/org.md` 定义的 `| Position | Count | ... |` 数值（Count 为 `0` 或状态写 `vacant`/`removed`/`none` 时仍命中 `'cfo'` / `'coo'` 并算作在编）。
2. **`found.size === 0` 时全员回退默认高管集**：line 217 写为 `return found.size > 0 ? found : new Set(DEFAULT_DIRECT_REPORTS)`。虽然 `orgText` 缺失或全空（line 208）回退默认 5 人有助于未建账本前兜底，但当 `org.md` **非空**且明确写为仅 CEO 无直属高管时，`found.size === 0` 触发与缺失文件同一回退路径，把空编单人公司强行放行成 5 人全编制。

## 失败类与同类排查

- **失败类**：#13 产品 Agent 行为决策与副作用合规（编制解析 fail-open 导致 `tools.guard()` 在裁编/空编场景完全形同虚设）。
- **同类排查**：核对 `content/state/org.md`（真实标准格式含 `| Position | Count |`、`## Six lines` 与底部说明段落；注意目前即便把某高管行 Count 改成 `0` 并在底部写注记提到其职责名，也会被同一全文正则误判为在编）。另外需确认全仓是否有第二处解析 `org.md` 编制人数（`rg -n "parseOrgRosterDirectReports|org\.md" packages/company-pack/src` —— 仅此处做委托守卫裁决）。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/delegation/compliance-guards.ts`（及 `tests/host/delegation/compliance-guards.spec.ts`）。
  - 区分「`org.md` 缺失/全空」与「非空有效编制文档」：非空编制解析出 0 名直属高管（例如仅 CEO）时返回空集合（阻止越编委派），不再盲目回退 `DEFAULT_DIRECT_REPORTS`；
  - 对表格行（`| Role | Count | ...` 当 Count 为 `0`）及显式空缺/移除标记行（如 `vacant`/`removed`/`unfilled`/`not staffed`/`空缺`/`0`）排除在在编集合外，且避免注释/说明段落误命中，同时兼容现有 `content/state/org.md` 章节标题与 `- role` 列表契约。
- **不改面**：`vendor/dsh/` 零字节；保持真实未修改 `content/state/org.md`（50 人默认配置）与现有紧凑列表测试全绿。
- **材料性判断**：属于越编委派确定性守卫 fail-open（P1），修改解析语义须补齐真单测（先红后绿）。

## 已修判定

- 当 `.dsh-company/kb/org.md` 非空且仅声明 CEO（无直属 VP）时，CEO 调用任意 `vp_cmo` / `vp_eng` / `vp_sales` / `coo` / `cfo` 均被确定性拦截。
- 当 `org.md` 中某角色行 `Count = 0` 或标注 `vacant` / `removed` / `not staffed`（或等价空缺标注）时，CEO 调用对应命名工具被拦截，未删除的活跃席位仍正常放行；标准 `content/state/org.md`（5 席）保持全通。
- `tests/host/delegation/compliance-guards.spec.ts` 新增对应红→绿用例通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：`pnpm test tests/host/delegation/compliance-guards.spec.ts`（全文正则 + `found.size === 0` 回退默认时，`| CFO | 0 | vacant |` / `- COO: removed` / 单人 CEO 编制仍判在编并放行具名 VP 工具，矩阵用例报 `expected [ 'cfo', 'cmo', 'coo', 'vp-eng', …(1) ] to deeply equal [ 'cmo', 'vp-eng' ]`）
- 绿：`pnpm test tests/host/delegation/compliance-guards.spec.ts`（同一命令；行结构化解析 + 主语判据：`Count=0`/`0人`/`0名`/全角`：0`/粗体 `**0**`/`vacant|removed|unfilled|tbd|缺编`/删除线/HTML 注释均置空席位，脚注散文不再激活席位，非空 0 席返回空集合并以 `rostered direct reports: none` 拦截全部 5 个具名工具）
- 提交：commit b151c588
