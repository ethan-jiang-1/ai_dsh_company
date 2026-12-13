# research/ · 研究题（名头）与活跃材料

研究按**研究题**组织：一个研究题 = 一个目录 + 一张题名页（`README.md`）。题名页是这轮研究的**名头**：
它回答「研究什么、服务谁、长出了哪些卡、有哪些材料」。研究材料住在题名目录内；研究收结、委托它的
最后一个活消费者离开后，整个目录原样迁入[研究归档](../_archive/research/README.md)。

题名页是**工作项**，有自己的位置：`调研中 → 已定性`（`已定性` = 结论已写出，仍可被活卡引用）。材料是**证据**，不设 status——给一份证据加状态只会造第二个真相源。归档题名页冻结，不回填。

短结论回 [issues](../issues/README.md) 或 [bugs](../bugs/README.md)，较长的证据阅读、综述、机制笔记住这里。
先从卡片链接选读，不必通读目录；半成品合法。

## 一个研究题长什么样

```
research/
  README.md              ← 本页：活跃题名索引（一题一行）
  <slug>/                ← 研究题（目录名 = 稳定 slug）
    README.md            ← 题名页（不是研究正文）
    YYYY-MM-DD-<slug>.md ← 研究材料
    ux/...               ← 同题资产
```

题名页模板（`> 结论：` 在 `已定性` 时必填；`> 归档：` 行只在归档后填）：

```markdown
---
status: 调研中
opened: YYYY-MM-DD
---

# <名头>：<一句话>

> 问题：这轮研究要回答什么
> 消费者：<发起 / 使用它的卡、bug、Note 或授权工作；写链接>
> 产出的卡：<研究结论落地后新立的卡；没有写 —>
> 结论：<已定性时一句话说清；调研中可省>
> 归档：YYYY-MM-DD（归档后补）

## 材料
| 文件 | 作用 | 日期 |
|---|---|---|
| [YYYY-MM-DD-<slug>.md](YYYY-MM-DD-<slug>.md) | 一句话作用 | YYYY-MM-DD |
```

## 约定

- **slug**：小写 kebab-case，不带日期；归档不改名。已有目录名保持原名，题名页给可读名头。
- **研究材料**：`YYYY-MM-DD-<slug>.md`，frontmatter 首字段 `topic`、第二字段一行 `intent`，不写 `status`
  （活跃材料带 status = 门禁红）。文件名日期 = 材料首写日期；`topic` / `intent` 说这份材料自己，不替代题名页。
- **题名页**：frontmatter `status: 调研中｜已定性` + `opened`；必须逐份点名 `.md` 材料（资产按目录或文件
  点名即可），并写全 `> 问题` / `> 消费者` / `> 产出的卡` 三行——缺一行就是名头没交代清楚。`已定性` 另须
  非空 `> 结论：`。材料只住题目录内，research 根不落散件。
- **消费者与产出的卡**：消费者 = 谁委托 / 使用这轮研究；产出的卡 = 研究结束后由它长出来的 issue / bug 卡。
  两者都写相对链接，没有就写 `—`。「产出的卡」是研究 → 卡的反向线索；新写卡在正文里再链回题名页，
  形成双向可回溯（历史归档不回填）。
- **归档**：最后一个活跃消费者离开后，整目录迁入[研究归档](../_archive/research/README.md)；迁移程序与
  索引规则住该页。归档后仍可被活跃卡引用；引用不等于让研究「复活」。

## 索引

| 研究题 | 状态 | 开题日 | 一句话说明 |
|---|---|---|---|
| [remote-agent-file-collaboration](remote-agent-file-collaboration/README.md) | 调研中 | 2026-12-13 | 远端多运行空间下 DSH 多智能体文件协作的并发写冲突：原生能力边界、历史裁决复核、路线比较与分阶段上线路径 |

（2026-12-11 dev-experimental-isolation-borrowing 随其唯一消费者卡结项整目录迁入[研究归档](../_archive/research/README.md)；结论已落地为 S1 实例账本启动签名、S2 实验包四口动态守卫与 S3 文档对齐，去向 = [隔离加固 Note](../../notes/implemented/process/2026-12-11-dev-experimental-isolation-hardening.md)。）

（2026-12-09 cultivation-clarity-for-chairman 随其落地卡结项整目录迁入[研究归档](../_archive/research/README.md)；结论已成培养区座位机制与事故现场入口的现行面，去向 = [培养下钻专页与事故现场入口 Note](../../notes/implemented/feature/2026-12-09-cultivation-drilldown-and-scene-bubble.md)。）

（2026-12-09 quality-gate-decay-and-bypass-economics 随其唯一消费者卡结项，整目录迁入[研究归档](../_archive/research/README.md)；结论已成为债务天花板 spec、`gate-wiring` 留证与守卫反查的现行机械面。）

（2026-12-08 typescript-alignment-with-vendor-dsh 随 `[3/3 · Phase 3]` 维护脚本全迁 TS 卡结项整目录迁入[研究归档](../_archive/research/README.md)；三张产出卡 `ts-align-01/02/03` 均已结，结论已成现行工程纪律。）

（2026-12-07 dsh-022-testing-harvest-round2 随 DSH 0.2.2 二轮测试、探针、诊断与防逃逸底座深化卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-07 dsh-022-testing-and-observability-harvest 随 DSH 0.2.2 原生测试与观测能力借鉴落地卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-06 dsh-0-2-2-upgrade-assessment 随 DSH 0.2.2 迁移 Slice 1–4 全部四张执行卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-06 chairman-native-company-ux 随 V6.5 Slice 1–4 全部四张执行卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-06 preset-surface-and-visibility 随精选公司角色选择器问题卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-05 ui-ux-change-regression-prevention 随 UI/UX 变更防回归四层体系落地及独立盲审收口迁入[研究归档](../_archive/research/README.md)。）

（2026-12-05 post-ux-bug-leakage-anatomy 随防线重构 Wave 1–3 全部三张问题卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-04 adr-lineage-and-disclosure 随 ADR 脉络与 DSH 原生 SSOT 卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-04 session-shape-ux 随管理者友好对话体验与 DSH 原生减重卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-01 notes-governance 随五张治理卡结项整目录迁入[研究归档](../_archive/research/README.md)；结论已成为 notes/ 三边机制、issue→note 边界与提示词面契约的现行规则。）

（2026-11-29 agent-eval-and-harness-evolution 随 Eval Wave 4 末张问题卡结项整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-11-28 flagship-ux-prototype 随原型差距收口精修卡结项迁入[研究归档](../_archive/research/README.md)。）

（2026-11-28 ux-ui-rethink 随旗舰 UX/UI 重塑与 DSH 标杆示范卡结项迁入[研究归档](../_archive/research/README.md)。）

（2026-11-26 dsh-native-ux-feasibility 随 UX/UI 升级卡结项迁入[研究归档](../_archive/research/README.md)。）

（2026-11-25 bug-prevention-and-discovery 随首卡与二期卡结项迁入[研究归档](../_archive/research/README.md)。）

（2026-11-20 quality-prevention 与 maintenance-surface-taxonomy 随末张活卡/请求收口迁入[研究归档](../_archive/research/README.md)。）

（2026-11-20 source-prevention-design随状态读取卡实施收口迁入[研究归档](../_archive/research/source-prevention-design/README.md)。）


（2026-11-15 tests-src-correspondence 随 tests-tree-axis 卡落地迁入[研究归档](../_archive/research/README.md)。）

（2026-11-14 dsh-notes-flow-borrow 与 test-asset-spiral 随其卡结项迁入[研究归档](../_archive/research/README.md)。）

（2026-11-13 五题全部定性且产出卡已结，随末张活卡迁入[研究归档](../_archive/research/README.md)。）

（2026-11-13 wiki-knowledge-map / adversarial-shape-matrix / workflow-entry-and-fact-checkpoint / test-asset-fence / dsh-test-strategy 五题产出卡均 `已结`，迁入[研究归档](../_archive/research/README.md)。）

（2026-11-12 bilingual-company 随 UI 落地卡归档，迁入[研究归档](../_archive/research/README.md)。）

（2026-11-12 startup-settings 随其落地卡归档，迁入[研究归档](../_archive/research/README.md)。）

（2026-11-11 dsh-native-orchestration-fit 随两张 issue 卡归档，迁入[研究归档](../_archive/research/README.md)。）


（2026-11-11 两产品结构审计题随其末张活卡归档，迁入[研究归档](../_archive/research/README.md)；同批 workflow + subagent 探索题也已归档。）
（2026-11-10 preset 委派架构 / SA-SQA 产物评审 / 组织协同拓扑三题随各自末张活卡归档，迁入[研究归档](../_archive/research/README.md)。）
（2026-11-08 VP-Eng 委派拓扑题随 workflow 通道卡归档，迁入[研究归档](../_archive/research/README.md)。）
（2026-11-07 需求识别/编号题与 VP-Eng 组队题随程序伞卡归档，迁入[研究归档](../_archive/research/README.md)。）

（2026-11-06 的角色新增面题随 SA/SQA 卡迁入[研究归档](../_archive/research/README.md)。）

（此前：2026-11-03 第五/第六轮打扫题随各自消费者卡迁入[研究归档](../_archive/research/README.md)。）

2026-11-01/02 的产品化与生命周期研究题已随各自消费者卡迁入[研究归档](../_archive/research/README.md)。

归档题名见[研究归档](../_archive/research/README.md)；本页只列活跃题名，不重复逐文件清单。

## 证据纪律

- 原始证据保留 URL、原句、版本 / 样本、获取限制与反证；分清事实、推论和实现状态。不能从 schema、
  一次运行或代理读数推出收益与真实采纳。
- 材料可服务多张卡。最后一张使用它的活卡离开时随题归档。
- 结构检查（`pnpm verify` 的 `backlog-liveness`）只证形状——题名页在场、frontmatter 状态合法、三行在场、
  索引按题登记、材料被题名页逐份点名；它不证明证据质量或方法有效。

## 收什么 / 不收什么

- **收**：服务活跃卡、值得保留的调研材料——推敲时攒的、被卡引用的、喂毕业判断的；半成品合法。
- **不收**：抛弃型草稿（按[policy §P4](../../docs/policy.md)留在仓内 gitignored 工具区）；价值
  越过所有卡的留存型参考（那类材料向[下游](../../notes/README.md)申请处理，不自行变成 Note）。

## 维护

- 新研究先建题目录与题名页，再写材料；不要先在 research 根落文件。
- 题名页的「消费者 / 产出的卡」随卡的生命周期更新；卡片归档时，若研究已无活跃消费者，整目录迁走。
- 本页只列活跃题名一行；归档索引一题一行。逐文件清单不在两个索引里重复。
