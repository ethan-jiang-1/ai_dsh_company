---
status: 已结
opened: 2026-12-30
---

# 梦之队整屏信息架构：四个一级入口、整屏三区、规矩归角色、待批归总部

> 立卡：2026-12-30 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审 Standards+Spec，无 blocker）
>
> **结论/去向**：note — [2026-12-30-hq-whole-screen-ia.md](../../../notes/implemented/feature/2026-12-30-hq-whole-screen-ia.md)（四入口、整屏三区、公司盘、规矩归角色、待批汇总部）

**问题与期望结果：** 用户 2026-12-30 反馈：公司角色躲在系统设置里，进入梦之队总部后界面很多、无所适从；要求「界面安排背后有逻辑」。Review 02 把方案收成整屏三句话（左 = 去哪儿，中 = 正在办的事，右 = 这场对话的现场）与四个按使用频率排的一级入口：梦之队总部（原「要务」）、档案室、公司角色、底牌与红线。目标是让每件事只有一处可找，且界面上的入口能与背后的公司盘、规矩、待批、角色数据对得上。

**当前情况：** 现行四页签在 `company-hq.tsx` / `hq-overview-sections.tsx`；Settings→公司角色、HQ→高管班子是同一份 roster 的两处入口；规矩库在「底牌与规矩」页但按 `targetRole` 存；`pendingByRole` 只在培养区消费；四页入口无公司盘切换；0 会话时底牌/档案被「先打开一个公司会话」挡住。全量证据与 9 条复核问题见 [Review 02](../research/hq-information-architecture/ux/review-02.html) 与[研究报告 §7](../research/hq-information-architecture/2026-12-30-hq-information-architecture.md)。

**未决问题：** 无。用户 2026-12-30 对 Review 02 回复「相当不错……按我们的 REPO 流程推动落地……直到所有的新界面规划完整落地」，并授权 setup goal 静默自主推进。D1–D4 按 Review 02 的推荐项执行：D1 入口顺序；D2 左右同名「档案室」；D3 规矩归公司角色且底牌页改名「底牌与红线」；D4 0 会话先做单按钮空态，host 侧按工作区根读取另开卡。

**下一步：** 按 A → B → C 落树（公司角色入口 → 四入口与删页签 → 待批合并与 trailing 角标），补齐 keyless 测试与真浏览器巡检，更新 docs 合同与本轮 Note，验收后归档。

## 范围与排除项

- **范围**：四入口（梦之队总部 / 档案室 / 公司角色 / 底牌与红线）及其 `sidebar.panellist` 注册、页内四页签撤除、公司角色页合并 Settings 默认角色与「高管班子」（含卡片下钻专页、默认角色页头下拉）、规矩库迁入角色、待批规矩建议汇入总部「需要你处理」与 `sidebar.panellist.trailing` 角标、四页统一「公司盘」切换、0 会话单按钮空态、右栏「作战室 / 档案室」纳入整屏规则、文案与验收用语同步。
- **排除项**：不改 `vendor/dsh/`；D4 的 host 侧 0 会话读取另开卡（本轮只做单按钮空态）；不删除右栏档案室，也不做数据源合并；不改既有 base palette；不做 DOM hack 的二级折叠菜单。

## 已知与未决

- 历史 ADR 与否决边界核对：`pnpm notes:for packages/company-pack/src/client/ux/company-hq.tsx`；[12-09 HQ 页签 Note](../../../notes/implemented/feature/2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md)「底牌与红线」被否的前提（规矩库在本页）随 D3 搬迁消失，本轮 Note 须显式取代该备选；[12-09 培养下钻 Note](../../../notes/implemented/feature/2026-12-09-cultivation-drilldown-and-scene-bubble.md) 继续有效。
- 复核后果：Review 01 两条判断已撤回——「决策与成品＝工作区全量 / 右栏档案室＝当前会话」不成立（两处读同一工作区文件）；「0 会话读底牌」不是纯 UI 改动能做到的（客户端 `workspaceFiles.read` 从 sessionId 解析 scope）。

## What 契约

- **Current -> Desired**：一个带四页签的总部 + Settings 里的「公司角色」 + 只在培养区可见的待批建议 → 左侧四个按频率排序的一级入口；总部只回答「现在要我做什么」并汇总一切等待董事长处理的事；档案室左右同名同源（右键为完整页、右栏为速览）；公司角色页可改新会话默认、点卡进专页（档案 / 规矩 / 培养）；底牌与红线只留公司级硬约束；四页页头都可切换公司盘。
- **失败路径 User Stories**：① 无会话时点底牌页 → 只给一个「让 CEO 带你填底牌」按钮与一句解释，不显示假数据、不显示「先打开一个公司会话」；② 没有公司盘的工作区 → 公司盘菜单里置灰并标「未初始化公司盘」，不能选中；③ 从聊天点培养入口 → 直达该角色的专页，仍能打开既有培养工坊；④ 任何入口不得再通过 `settings.section` 设默认角色；⑤ 只有一个角标（总部的 trailing），数必须等于总部「需要你处理」列表数。
- **Schema / 硬不变量**：`HqSection` 的四值不再控制页签；四个 panel id 各自唯一且稳定；旧 `openHq(section)` 深链、快捷键、冷启动都映射到新 panel；四页的 `公司盘` 都读同一个 scope store；规矩只住「公司角色」；`settings.section` 不再注册 `agent-presets`；`vendor/dsh/` 零改动。
- **预约定公开 Seam（抓什么 / 漏什么 / 耗时）**：`CompanyHqPage` 的 section 参数与 `registerWaveS3Ux` 的四 panel 注册 + `sidebar.panellist.trailing` 注入（抓入口/深链/角标/公司盘与空态，漏真模型语义与视觉品味，单测 <5s）。
- **Out of Scope**：host 侧 0 会话读盘（另卡）；删除或合并右栏档案室；改 DSH 原生侧栏/设置槽位；重新设计内容数据模型；修 12-09 已结的其他决定。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/client/ux/company-hq-ia-02.spec.ts` | 四 panel id 齐全且 order 为 20/21/22/23；总部无四页签；四页都有公司盘；0 会话底牌只给单按钮空态；规矩只在公司角色；总部「需要你处理」含规矩建议；trailing 角标 = 列表数；Settings 无 agent-presets | 改回一个 HQ panel、删掉一个入口、角标缺失、再注册 settings.section、规矩回去底牌页，任一即红 |
| `pnpm exec vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/onboarding-ux.spec.ts tests/client/ux/company-hq-wave3-b2.spec.ts tests/client/ux/company-hq-wave3-c.spec.ts` | 既有 HQ / 空盘 / 深链 / 培养用例按新入口更新并全绿；`openHq('strategy'|'cultivation'|'ledger')` 映射到对应 panel，不再写回页签 | 任一深链仍落旧 section / 旧 tab 文案残留在 UI，即红 |
| `pnpm typecheck && pnpm lint` | client 四入口新代码零类型错误 / lint 违例；`vendor` 零改动 | 任一 TS/lint 错，或修改 `vendor/dsh/`，即红 |
| `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` | 真 Chromium：四入口可见、无横向溢出、对比度 AA、en 零残中 | 任一入口缺失或出现旧页签，即红 |
| `pnpm verify` | 门禁全绿（除既有 dist-freshness 警告）；索引/研究题名/卡片形状通过 | 任一 verify 门失败即红 |

## 关闭条件

- 上表验收全部实跑通过；docs 合同与本轮 Note 同 diff 落盘；`pnpm verify` 全绿（既有警告除外）；并行双轴只读盲审无 blocker。

## 落地证据

- 改了哪些系统面：`packages/company-pack/src/client/ux/{company-hq.tsx,company-hq-slots.tsx,hq-overview-sections.tsx,hq-governance-sections.tsx,hq-section-store.ts,register-s3-ux.ts,hq-loaders.ts}`、`packages/company-pack/src/client/preset-picker/{types.ts,register-curated-preset-picker.ts,CuratedDefaultRoleSelect.tsx}`、`packages/company-pack/src/client/locales.{zh,en}.ts`、`docs/contracts/{client-ui,cultivation}.md`、`packages/company-pack/src/README.md`、`probes/browser-visual/cdp-probe.ts`、`checks/lanes/ui-scene.entry.ts`、`tests/client/ux/company-hq-ia-02.spec.ts` 与相关旧测。
- 实跑命令与结果：`pnpm exec vitest run tests/client/ux/company-hq-ia-02.spec.ts` → 5 passed；`pnpm test` → 477 files / 5412 tests passed；`pnpm typecheck` → PASS；`pnpm lint` → PASS；`pnpm verify` → ALL PASS（仅既有 dist-freshness 警告）；`source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` 与 `--lang en` → ALL PASS。
