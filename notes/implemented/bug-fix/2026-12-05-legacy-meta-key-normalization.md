# Agent Note: 旧盘 meta 的键与词在一个归一入口解释，新盘写法不变

Status: implemented

> Owns: `packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`
> Pin: `tests/tools/meta-shape-parity.spec.ts`
> Supersedes: 无

## 问题

2026-10 及更早的公司盘把 `meta.md` 写成中文键（`类型:` / `结果:` / `一句话结论:`），值也是中文词（`诊断` / `已完成`）。解析器认这些行，但目录生成器、面板与仓库审计三处都只查英文键 `type`/`result`/`summary`：合法旧盘被整盘判「缺行 type」，62/62 份成品在档案室与 HQ 台账显示成「元信息异常 / 未分型 / 未填写摘要」（`BUG-568`）。这是同族第三次在「解析成功、校验只看一种拼写」上复发（`BUG-502`/`503` 是解析器与形状不共享同一真相）。

## 决定

在 catalog 的形状与取值层设**一个归一入口**：`metaFieldOf` 读字段（规范键优先，缺失/空白回落到别名键），`normalizeMetaType`/`normalizeMetaResult` 归一词表。形状检查（`metaProblemsOf`/`validateMeta`）与目录取值（`buildDeliverablesCatalog`）共用它；生成器与面板因此没有第二套判据。

归一词表的判据是**可逆的显示关系**：旧词逐字等于规范值的 zh 目录标签（`决策/生产/诊断/口径问答` + 7 个结果词），于是面板显示与盘上原文一字不差。词表外旧值（`立项评估`、`通过（有条件）`）**不猜**，仍交形状检查判「不在词表」——归一不是把无法解释的数据洗白。

## 备选方案

1. **迁移旧盘文件**（把 62 份 meta 改写成英文键）：被否。公司盘是用户数据，旧盘可能来自已分发的模板；迁移脚本要处理每个用户的盘，而读取侧仍会遇到未迁移的盘。归一入口一次覆盖所有旧盘。
2. **只改面板（TS），不改生成器（JS）**：被否。生成的索引是面板的数据源；只改一侧会让索引继续写空 `type`/`summary`，面板无从显示。
3. **只做「legacy 可读」标记、仍然显示未分型**：被否。用户要的是能按类型/结论筛选；把合法内容标成「可读但未分型」等于保留同一个数据错显。
4. **把中文词映射成任意近似分型（如 `立项评估` → `diagnostic`）**：被否。显示会与盘上原文不一致，等于用猜测覆盖数据；词表外值留给数据维护者修正。

## 后果

- **买到**：旧盘与新盘走同一条读取路径；新增字段/词表只改一处；面板显示与盘上原文一致（`诊断` 仍是 `诊断`）。当前 dev 盘重跑索引后 62/62 有类型、60/60 非空结论，`metaProblem` 从 62 条降到 5 条真数据问题（4 条 `slug` 带日期前缀、1 条 recon-pack 词表外值）。
- **付出**：`src/lib` 的 R2 口径把中文值当「用户可见文案」计棘轮，所以值表用标识符键（`决策:`）而不是字符串字面量；新增别名时 TS 与 tools 孪生要同步（由 `meta-shape-parity` 对拍）。
- **显式未覆盖缺口**：`tools/repo/converge.mjs` 的续跑分支仍自己用正则读英文键（收敛是维护者动作，旧盘不走续跑）；`participants`/`wallClock` 等未进目录的字段未纳入别名词表。

## 验证

- 三处同源：[meta-shape-parity.spec.ts](../../../tests/tools/meta-shape-parity.spec.ts) 的旧盘矩阵行（`legacy keys` / 缺 type / 词表外值 / 规范键优先）——撤掉归一后三处同报「缺行 type」。
- 取值与显示：[catalog-contract.spec.ts](../../../tests/client/contract/catalog-contract.spec.ts) 的 BUG-568 用例（旧盘 `type/result/summary` 归一到与英文键相同结果；旧词与 zh 标签逐字互逆）。
