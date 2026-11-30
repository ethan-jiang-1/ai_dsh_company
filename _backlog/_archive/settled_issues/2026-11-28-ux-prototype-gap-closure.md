---
status: 已结
opened: 2026-11-28
---

# 梦之队旗舰 UX/UI 原型差距收口精修（P1–P2）

> 立卡：2026-11-28 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（`fa018a3e-38f8-473e-8ed7-c3bce5d2b572` 两轮盲审 APPROVE，0 Blocker）
>
> **结论/去向**：note — [W0–W5 与 P1–P2 旗舰 UX/UI 实现 Note](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)
> **来源调研**：[flagship-ux-prototype](../research/flagship-ux-prototype/README.md) · [完整交互 HTML 原型](../research/flagship-ux-prototype/dream-team-flagship-prototype.html) · [设计意图说明](../research/flagship-ux-prototype/2026-11-28-design-intent-and-prototype-guide.md)

**问题与期望结果：** 经真实无头 Chromium 对全部 11 个实盘页面逐页截屏并与完整交互 HTML 原型比对，确认 DSH 12 项机制骨架已接通，但在品牌统一、角色视觉识别、搜索框/看板/在场/策略表单几何布局、对话芯片与卡片层次、以及培养工坊首屏信噪比方面仍存在 10 项高感知视觉与交互落差（综合还原度 ~70%）。本卡目标是在**绝对不修改 `vendor/dsh/` 一字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）的前提下，通过 P1–P2 两个短波精修将实盘 11 页整体体验拉齐至原型水准（~92%），并经独立只读盲审与逐页真浏览器实拍验收收口。
**当前情况：** `packages/company-pack/` 已完成 W0–W5 与原型基准提交（`336822ec`），`vendor/dsh/` 绝对只读铁律已内化进 `.githooks/pre-commit` 与 `docs/policy.md §P0`（`d3346f88`）。
**未决问题：** 空白态输入框内 `CommandScopeHint`（`斜杠命令要等会话开始后才回话`）与培养看板既有单测/契约的兼容边界，在改动前先读相关 `tests/` 确认，绝不破坏既有诚实边界或削弱断言。
**下一步：** 用户已明确授权「立卡后直接开干 `/goal` 驱动」，立即按 Wave P1 → Wave P2 → 11 页实拍对比 → 独立只读盲审 → 归档收口顺序执行。

---

## 范围与排除项

### 纳入范围（严守 `packages/company-pack/` 与 `tests/` / `snapshots/` / `docs/`）

1. **Wave P1 · 全站高感知视觉与布局对齐**：
   - **P1.1 全站品牌统一**：在 `packages/company-pack/src/client/index.ts` 补注册官方单槽 `sidebar.brand.mark`（复用 `DreamTeamHeroMark`），消除左上角默认鲸鱼与 Hero 中心六边形分裂。
   - **P1.2 六高管 WCAG AA 头像色系**：在 `packages/company-pack/src/client/ui/styles.ts` 为 `.wk-role-avatar[data-role='ceo|vp-eng|vp-sales|coo|cfo|cmo']` 补齐 6 色令牌，消除 HQ 6 高管墙与 `company-role://` 档案的 6 个无色灰方块，并加固 CSS 单测守卫。
   - **P1.3 搜索框 100% 撑宽**：修复 `.wk-search-bar` 内 `<Input>` 宽度，根治右栏档案室与 960px 总部里占位文字被截断成 ~180px 残缺条的问题。
   - **P1.4 右栏看板窄容器垂直分组堆叠**：右栏聚合态 `.wk-hub-body .wk-board` 切换为垂直分组列（`flex-direction: column`），彻底消除第三列「完成」腰斩与底部横向滚动条。
   - **P1.5 作战室「在场」列表重构**：移除错位伪表头与硬边框按钮，改为无框通栏 hover 行 + 左侧角色色标徽章 + 两行信息 + 右侧状态 Tag + 按需旁路按钮；清理底部冗余工程注解行并保持全部可访问名与既有语义。
   - **P1.6 总部「启动策略」去双标题与等宽规整表单**：在总部传 `compact` 消除「策略 改动即时生效 / 项目策略」双重叠壳；表单约束 `max-width: 560px` 且原生 `Menu` 下拉触发器与输入框等宽对齐；清除过时抽屉话术「关掉这一栏」。
   - **P1.7 残余工程文案与空白行清理**：`LedgerTab` 清除过时的「每 30 秒同步」（改用投影实时语义）；`DeliverablesTab` compact 态将 `刷新` 并入摘要行消除顶部空白行；HQ「公司会话」显示真实会话标题 + 12px 角色色标徽章；核查并优化空白态 `CommandScopeHint` 视觉噪点。
   - **P1.8 主对话流芯片与卡片质感升级**：`userText` 角色芯片改为紧凑短名（`VP-Eng` / `CFO`，全称放 `title` tooltip）；`DelegationCard` 卡片头补角色色标徽章与直达 `查看轨迹/子会话` 按钮；待拍板 `request_signoff` 卡加暖琥珀强调边框；`SessionRowPulseHover` 补 12px 角色色标徽章。
2. **Wave P2 · 培养工坊降噪、卷宗/角色联动补全与盲审收口**：
   - **P2.1 HQ 培养工坊首屏轻量化**：将「不用你操作」的 `journal 素材` 默认折叠（`<details>` 展开完整保留）；右侧空培养工坊改为居中呼吸感欢迎态消除 400px 空白盒；在 HQ 培养工坊支持按 6 高管角色切换只读查看方法层（严守非 `viewerRole` 不越权显示写操作按钮的既有红线）；记录出处文件路径优先用 `PathLabel` 呈现。
   - **P2.2 动议卷宗与高管档案交互补全**：`company-motion://` 草稿扫描优先读 `<dir>/drafts/`，空时回退扫描 `<dir>/` 下除 `final.md` / `meta.md` 外的 `.md` 草稿文件；`company-role://` 点击「培养此角色」将目标 `roleId` 透传至 HQ 培养工坊。
   - **P2.3 全量验收与归档**：补齐回归单测与多视口/11 页实拍重验、拉起无历史上下文只读 `research` 子代理盲审清零 blocker、同步收口 Note/合同并归档本卡与 `flagship-ux-prototype` 研究题。

### 明确排除项（绝不越界）

- **绝对禁止改动 `vendor/dsh/` 一字节**（`git diff --name-only vendor/dsh` 与 `git -C vendor/dsh status --porcelain` 必须恒为空）。
- 不改 Hero 中心上游固定标语 `探索未至之境 预览版`（`EmptyHero.tsx` 非槽位）。
- 不尝试隐藏/魔改上游 `ReferenceChip` 封闭外观内置图标。
- 不干预上游 `ui-chat` 已完成步骤的默认折叠行为。
- 不把底栏 `检核 ▾` 改成无 slug 参数的盲发执行（保留安全草稿填入，一键运行留在 `company-motion://` 卷宗内）。
- 不新增门禁或探针文件（严守 `policy §P2` 封顶）；不削弱 `coverage-ratchet` 基线。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` | 输出均为空，`vendor/dsh/` 零字节改动 | 任一输出非空或 `.githooks/pre-commit` 拦下 |
| `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` | 客户端构建、6 套 tsconfig、oxlint、static-audit、jscpd 全部 exit 0 | 类型错、未声明 locale key、硬编码颜色/中文或重复块 |
| `pnpm verify && pnpm notes:audit` | 75/75 结构门禁 ALL PASS，notes-audit 硬项全 0 | 门禁任一项 FAIL 或 `ui.expected.json` 漂移 |
| `pnpm test && pnpm coverage:ratchet` | 全部 Vitest 回归绿 + 覆盖率棘轮 0 回归（含新增 `.wk-role-avatar` 6 色 / `sidebar.brand.mark` / `.wk-search-bar` / `.wk-board` / 卷宗草稿兜底 / 培养角色切换单测） | 任一 spec 失败或分支覆盖率跌破基线 |
| `source run/env.sh && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated --expected --audit-layout && node checks/lanes/ui-scene.entry.mjs --isolated --lang en --audit-layout` | 真 Chromium 加载零错误，zh/en 42 项多视口几何与 2 页签金样全绿，en 0 CJK | 挂载失败、金样文本不符、几何越界或控制台报错 |
| 全站 11 页真实 Chromium 截屏目视核验 + 独立只读 `research` 子代理盲审 | 全部 11 页无鲸鱼/灰头像/截字搜索框/横滚看板/错位在场/双标题策略/巨型白框，盲审 `APPROVE`（0 blocker） | 任一页面存在上述视觉回归或盲审仍有 blocker |

## 落地证据

- **改了哪些系统面（路径）**：`packages/company-pack/src/client/{index.ts,locales.ts}`、`packages/company-pack/src/client/ui/{Brand.tsx,DelegationCard.tsx,styles.ts}`、`packages/company-pack/src/client/tabs/{company-tabs.tsx,DeliverablesTab.tsx,LedgerTab.tsx}`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/cultivation/{CultivationBoard.tsx,CultivationBoardSections.tsx,CultivationInbox.tsx,cultivation-copy.ts}`、`packages/company-pack/src/client/ux/{company-hq.tsx,company-resources.tsx,company-user-text.tsx,register-s3-ux.ts,session-chrome.tsx}`、`snapshots/visual/company-shell/ui.expected.json`、`tests/client/`（13 份回归 spec + `tests/BUG-COVERAGE.generated.md`）、`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`、`notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md`。`vendor/dsh/` 严格零字节改动。
- **提交链**：立卡 `fe8abd3e` → P1 视觉与几何精修 `e724238d` → P2 培养工坊降噪与卷宗/角色闭环 `b3686aac` → 真机 16 页实拍像素修正 `1e44d7a0` → 首轮盲审 B1–B5 + N1/N4 清零 `33612923` → 文档/Note 同步与归档收口提交。
- **实跑命令与结果**：
  - `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` → 均为空（HEAD 钉 `b830ec95`）；
  - `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` → 全部 exit 0（oxlint 0/0、static-audit 176/0、jscpd 0 clones）；
  - `pnpm test && pnpm coverage:ratchet` → 311 文件 / 2,968 用例全绿，覆盖率棘轮 0 回归；
  - `pnpm verify && pnpm notes:audit` → 75/75 PASS（1 SKIP `replay-ui-freshness`），`doc-budget` `client-ui.md` 6146/6656B，`notes:audit` 硬项全 0；
  - `source run/env.sh && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated --expected --audit-layout --evidence-shots runtime/tmp/flagship-ux-evidence && node checks/lanes/ui-scene.entry.mjs --isolated --lang en --audit-layout` → 真实 Chromium 加载零错误，zh/en 42/42 几何检查与 2 页签金样全绿，en 0 CJK；
  - 全站 16 页真机 Chromium 端到端实拍（`runtime/tmp/gap-audit-after/r01`–`r16` + 4 张多视口/暗色图）全部目视核验通过（`presenceMetrics` 623/623 通栏、`ceoInboxPathLabelCount=1`、`consoleProblems=[]`），独立只读盲审子代理（`fa018a3e-38f8-473e-8ed7-c3bce5d2b572`）两轮复审 **`APPROVE`（0 Blocker）**。

## 关闭条件

- Wave P1–P2 全部验收标准在真实源码与真实 Chromium 中全绿；
- 独立只读 `research` 子代理盲审返回 `APPROVE`（0 blocker）；
- 同步更新收口 Note 与活文档，本卡与 `flagship-ux-prototype` 研究题同批归档，交付可运行 Web 观察窗与收尾六行回执。
