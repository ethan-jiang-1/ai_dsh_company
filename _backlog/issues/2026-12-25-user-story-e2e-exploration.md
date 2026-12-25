---
status: 推敲中
opened: 2026-12-25
---

# 推敲：用户故事驱动的轻量端到端探索——Story Charter 输入 + 最低层下沉 + no_claim

> 立卡：2026-12-25 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：未定 ｜ 可关闭：否

**问题与期望结果：** 现在每次「启动测 bug」都靠临场发挥（八路读代码侦察），缺陷发现不沉淀成探索输入，端到端也不断长慢资产。用户 2026-12-25 读完 `lightweight-user-story-e2e.md` 后要求：以 owner 身份判断采纳什么、给出计划，并**真的报出 BUG**。期望结果：用只读手册/需求写出的 Story Charter 驱动一次真实端到端探索，产出可复现的缺陷卡与最低层沉淀方案；决定是否把「Story Charter → 干净上下文探索 → Repro-First → 最低层」作为常规找 bug 方式。

**当前情况：** 第一轮已跑（2026-12-25）：
- 研究题与材料：[user-story-e2e-exploration](../research/user-story-e2e-exploration/README.md)（Story Charter 12 条、实跑记录、失败现场）。
- 实跑覆盖：总部要务、档案室四档计数/搜索/全文/打开、台账、作战室、角色切换、真模型一句话、切换工作区、重启自检。
- 报出缺陷：[BUG-1181](../bugs/BUG-1181-window-restart-selfcheck-composer-not-ready.md)（窗口 `--restart` 后真页面自检 `composerReady=false`，两次失败、`--detach` 重试通过；`ui-scene --isolated --lang en` 同族一次失败）、[BUG-1182](../bugs/BUG-1182-debt-ceiling-metric-list-misses-new-exemption-meta.md)（debt-ceiling metric 清单未同步 R8-F3 新元数据族 → `pnpm test` 红）、[BUG-1183](../bugs/BUG-1183-cultivation-bad-frontmatter-fixture-stale-after-strict-envelope.md)（cultivation 旧夹具被 R8-F4 严格 frontmatter 拒 → `pnpm test` 红）。
- `pnpm test` 全量：`Tests 2 failed | 4921 passed (4923)`；`pnpm verify` ALL PASS。
- 未定性观察（不立卡）：台账/HQ 首开 6–9 秒；切工作区后 HQ 仍显示旧盘；AttentionTab cwd 过滤仍 fail-open 但上游已 fail-closed；归档会话点击未生效。

**未决问题：** ① 这批 Story Charter 的「故事可发现率」是否高于读代码侦察（待做回顾抽样）？② 「最低层三问」要不要写进 bug 卡形状（`backlog-liveness` 已有 owner）？③ no_claim 清单放 `docs/testing.md` 还是留在研究材料？④ BUG-1181 的根因是探针缺一步还是产品侧缺默认工作区？

**下一步：** 先做「故事可发现率」回顾（抽 R7/R8 的 20–30 张卡逐张问 Charter 能否发现），再决定是否升格为 RFC/Note；不新增门禁文件、不新增常驻 E2E 车道。

## 范围与排除项

- 范围：探索输入资产（Story Charter）、实跑证据、缺陷卡、最低层沉淀建议。
- 排除：不改 `vendor/dsh/`；不新开 gate（`MAX_GATES=58`）；不把 Story Charter 做成测试资产；不在阻塞 CI 放运行时 LLM。

## 已知与未决

- 历史 ADR 与否决边界核对：`pnpm notes:for tests/failure-classes.md`（8 篇）与 `pnpm notes:for docs/testing.md`（36 篇，含 rejected `2026-12-21-prepush-diff-mutation-and-archive-revert-gate`）；「探索→DSH 原生下沉」= `notes/archived/testing/2026-11-29-exploratory-mining-dsh-native-sinking.md`；「前道 keyless 契约守卫」= `notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md`。
- 未决：是否把本轮方法写进 `_backlog/methods/` 或 `docs/guides/`；是否给 bug 卡加「最低层」字段；是否做 `no_claim` 表。

## 方案与取舍

- 采纳（候选）：Story Charter 当探索输入（放 `_backlog/research/`，不进 tests）；黑盒定预期/灰盒找路 + Repro-First；「最低层三问」成为默认动作；no_claim 清单；用「钻空子对手」视角看门禁自身。
- 不采纳：照搬 brief 五层重资产；新开 QA skill / 第 59 道 gate；100 次 CI 复跑原样照搬。
- 取舍：先出证据（本轮）→ 回顾可发现率 → 再决定是否升格。

## 事实与读者

- 事实（新增）：研究题 [user-story-e2e-exploration](../research/user-story-e2e-exploration/README.md)；缺陷卡 [BUG-1181](../bugs/BUG-1181-window-restart-selfcheck-composer-not-ready.md)。
- 唯一入口：本卡 → 研究题 → 材料。
- 读载体 / 写载体：`_backlog/`（研究材料、卡）；不改产品代码。
- 环境坏法：无（本轮只读探索 + 报卡）。

## 采纳裁决（2026-12-25，owner）

- 采纳：Story Charter 作探索输入（研究材料，放 `_backlog/research/`，不进 `tests/`、不进 CI）；bug 卡新增 `## 最低层下沉` 栏（本轮三张已带）；「黑盒定预期 / 灰盒找路 + Repro-First」用于后续探索。
- 不采纳：不新增 gate 文件（`MAX_GATES=58`）；不把 Story Charter 做成测试资产；不照搬 brief 的五层重资产 / 100 次 CI 复跑。
- 下一轮：做「故事可发现率」回顾（抽 R7/R8 的 20–30 张卡），据此决定是否升格 Note 并铺开。

## 关闭条件

- 回顾抽样给出「故事可发现率」并据此给出采纳/不采纳的结论（`去向` 选定：note / implementation / none / rejected）。
- BUG-1181 有定位结论（修复或转「以后做」）。
